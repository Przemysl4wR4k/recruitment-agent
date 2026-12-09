# Agent rekrutacyjny – Przemysław Rak

Agent AI, który odpowiada na pytania rekruterów o moje CV, doświadczenie, projekty, umiejętności i ograniczenia. Zbudowany jako zadanie rekrutacyjne (etap 1) na stanowisko **Forward Deployed Engineer** w MKM Labs.

- **Chat w przeglądarce:** https://recruitment-agent-rosy.vercel.app
- **Dostęp programowy:** REST, MCP i A2A (opis niżej), specyfikacja: [`/api/openapi.json`](https://recruitment-agent-rosy.vercel.app/api/openapi.json)
- **Dostęp:** token od kandydata (przekazywany jednorazowym linkiem). Bez tokenu żadne zapytanie nie dociera do modelu.

Agent odpowiada **wyłącznie** na podstawie [`knowledge/profile.md`](knowledge/profile.md). Jeśli czegoś tam nie ma, mówi wprost, że nie wie, i odsyła do mnie mailowo. Wyniki testów zachowania: [`evals/RESULTS.md`](evals/RESULTS.md).

---

## Spis treści
1. [Jak się połączyć](#1-jak-się-połączyć)
2. [Architektura](#2-architektura)
3. [Bezpieczeństwo](#3-bezpieczeństwo)
4. [Testy](#4-testy)
5. [Decyzje techniczne](#5-decyzje-techniczne)
6. [Jak pracowałem z AI](#6-jak-pracowałem-z-ai)
7. [Uruchomienie lokalne i self-hosting](#7-uruchomienie-lokalne-i-self-hosting)
8. [Znane ograniczenia](#8-znane-ograniczenia-świadome-uproszczenia)
9. [Co zrobiłbym dalej](#9-co-zrobiłbym-dalej)

---

## 1. Jak się połączyć

Wszystkie interfejsy używają tego samego tokenu (`Authorization: Bearer pr_…`), tych samych limitów i tych samych zabezpieczeń, bo przechodzą przez jeden wspólny rdzeń.

### REST

```bash
curl -s https://recruitment-agent-rosy.vercel.app/api/v1/chat \
  -H "Authorization: Bearer $AGENT_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{"message": "What commercial experience does he have?"}'
```

Odpowiedź:

```json
{
  "reply": "Przemek has about 4 years of full-time commercial experience as a Frontend Developer…",
  "model": "claude-opus-5-5",
  "usage": { "input_tokens": 27, "output_tokens": 210, "cache_read_tokens": 8097, "cost_usd": 0.0074 }
}
```

Pytania uzupełniające: serwer nie przechowuje rozmów, więc poprzednie tury przekazuje klient w polu `history` (maks. 12):

```json
{ "message": "And at Samsung?", "history": [
  { "role": "user", "content": "What did he do at AirSlate?" },
  { "role": "assistant", "content": "…" } ] }
```

Kody błędów: `400` (walidacja), `401` (token), `403` (wyczerpany limit tokenu), `413` (za duże body), `429` (rate limit, nagłówek `Retry-After`), `502` (błąd dostawcy modelu), `503` (agent wyłączony lub dzienny budżet wyczerpany).

### MCP (Model Context Protocol)

Endpoint `POST /api/mcp` (Streamable HTTP, bezstanowy), jedno narzędzie tylko do odczytu: `ask_candidate(question, history?)`.

**Claude Code:**

```bash
claude mcp add --transport http recruitment-agent \
  https://recruitment-agent-rosy.vercel.app/api/mcp \
  --header "Authorization: Bearer $AGENT_TOKEN"
```

**Claude Desktop** (`claude_desktop_config.json`, przez `mcp-remote`):

```json
{
  "mcpServers": {
    "recruitment-agent": {
      "command": "npx",
      "args": ["mcp-remote", "https://recruitment-agent-rosy.vercel.app/api/mcp",
               "--header", "Authorization:${AUTH_HEADER}"],
      "env": { "AUTH_HEADER": "Bearer pr_…" }
    }
  }
}
```

**Surowe JSON-RPC:**

```bash
curl -s https://recruitment-agent-rosy.vercel.app/api/mcp \
  -H "Authorization: Bearer $AGENT_TOKEN" \
  -H "Content-Type: application/json" -H "Accept: application/json, text/event-stream" \
  -d '{"jsonrpc":"2.0","id":1,"method":"tools/call","params":{"name":"ask_candidate","arguments":{"question":"Jakie ma ograniczenia?"}}}'
```

### A2A (Agent2Agent, protokół 0.3)

- Wizytówka agenta (publiczna): [`/.well-known/agent-card.json`](https://recruitment-agent-rosy.vercel.app/.well-known/agent-card.json)
- Endpoint JSON-RPC: `POST /api/a2a`, metoda `message/send` (części tekstowe). Odpowiedź synchroniczna, bez zadań i bez pamięci rozmowy.

```bash
curl -s https://recruitment-agent-rosy.vercel.app/api/a2a \
  -H "Authorization: Bearer $AGENT_TOKEN" -H "Content-Type: application/json" \
  -d '{"jsonrpc":"2.0","id":"1","method":"message/send","params":{"message":{"kind":"message","role":"user","messageId":"m1","parts":[{"kind":"text","text":"Is he available immediately?"}]}}}'
```

### Chat w przeglądarce

Logowanie tokenem wymienia go na podpisane ciasteczko sesji (`HttpOnly`, `Secure`, `SameSite=Strict`, 8 h). Odpowiedzi są strumieniowane.

---

## 2. Architektura

```mermaid
flowchart LR
  subgraph K[Klienci]
    R["Rekruter<br/>przeglądarka"]
    A["Agent rekrutera"]
    ADM["Admin<br/>przeglądarka"]
  end

  subgraph V["Vercel fra1 · Next.js 16"]
    P["proxy.ts<br/>CSP z nonce dla stron"]
    W["/api/chat<br/>streaming, cookie sesji + CSRF"]
    REST["/api/v1/chat<br/>REST + OpenAPI"]
    MCP["/api/mcp<br/>MCP: ask_candidate"]
    A2A["/api/a2a<br/>A2A 0.3"]
    AP["/api/admin/*<br/>tylko rola ADMIN"]
    GATE["Bramka w każdej trasie<br/>kill switch → limit body →<br/>uwierzytelnienie → walidacja zod"]
    S["service.ts<br/>wspólny rdzeń"]
    ADMIT["admitCall<br/>blokada Postgresa: liczniki<br/>+ rezerwacja 0,05 $"]
    CORE["core.ts<br/>cały profil w prompcie (cache)<br/>strażnik wycieku w strumieniu"]
    SETTLE["settleCall<br/>rzeczywisty koszt i status"]
  end

  DB[("Neon Postgres · Prisma<br/>hashe tokenów, próby logowania,<br/>zdarzenia bez treści rozmów")]
  LLM["Anthropic API<br/>Claude Opus 5.5 + fallback przy odmowie<br/>limit wydatków workspace"]

  R -->|strona| P
  R -->|fetch + cookie| W
  A -->|Bearer| REST & MCP & A2A
  ADM -->|cookie lub Bearer| AP
  W & REST & MCP & A2A --> GATE --> S --> ADMIT
  ADMIT -->|przyjęte| CORE --> SETTLE
  ADMIT -.->|"429 / 403 / 503 + Retry-After"| S
  CORE <--> LLM
  ADMIT & SETTLE & AP <--> DB
```

Kolejność w każdym zapytaniu: kill switch → limit rozmiaru body → uwierzytelnienie → walidacja (zod, schemat ścisły) → **atomowe przyjęcie** (pod blokadą Postgresa: limity minuty, godziny, tokenu, kosztu dziennego tokenu i budżetu globalnego, od razu rezerwacja kosztu) → model (przy odmowie filtra automatyczny fallback) → strażnik odpowiedzi → rozliczenie rezerwacji rzeczywistym kosztem. Nieuwierzytelnione żądania nie dotykają modelu ani limitów.

| Warstwa | Technologia |
|---|---|
| Aplikacja | Next.js 16 (App Router), React 19, TypeScript, Tailwind 4 |
| Hosting | Vercel, region Frankfurt (`fra1`), auto-deploy z `main` |
| Baza | PostgreSQL (Neon, Frankfurt) przez Prisma 7 |
| Model | Claude Opus 5.5 (Anthropic API), cały profil w kontekście z prompt cachingiem |
| Protokoły | REST + OpenAPI 3.1, MCP (`@modelcontextprotocol/sdk`), A2A 0.3 |
| CI | GitHub Actions: typecheck, lint (w tym reguły a11y), testy jednostkowe, build, `npm audit`, gitleaks, build obrazu Docker; CodeQL; Dependabot |

Najważniejsze pliki:

| Plik | Rola |
|---|---|
| [`knowledge/profile.md`](knowledge/profile.md) | Jedyne źródło wiedzy agenta (wbudowywane w build) |
| [`src/lib/agent/prompt.ts`](src/lib/agent/prompt.ts) | Prompt systemowy |
| [`src/lib/agent/service.ts`](src/lib/agent/service.ts) | Wspólny rdzeń dla wszystkich kanałów |
| [`src/lib/agent/core.ts`](src/lib/agent/core.ts) | Wywołanie modelu, streaming, strażnik odpowiedzi |
| [`src/lib/agent/guard.ts`](src/lib/agent/guard.ts) | Walidacja wejścia, sygnały injection, kontrola wycieku |
| [`src/lib/auth.ts`](src/lib/auth.ts), [`src/lib/limits.ts`](src/lib/limits.ts) | Tokeny, sesje, limity i budżet |
| [`evals/`](evals/) | Testy zachowania agenta |

---

## 3. Bezpieczeństwo

### Dostęp
- **Tokeny:** 256-bitowe, losowe. W bazie trzymany jest tylko **hash SHA-256**, prefiks do rozpoznania w panelu, rola (`REVIEWER` / `ADMIN`), data ważności i limit zapytań. Unieważnienie działa natychmiast, także dla aktywnych sesji (sesja jest sprawdzana w bazie przy każdym zapytaniu).
- **Funkcje administracyjne** (`/admin`, `/api/admin/*`) zawsze wymagają roli `ADMIN`.
- **Web:** ciasteczko sesji podpisane HMAC, ochrona CSRF przez sprawdzanie `Origin`, blokada logowania po 20 nieudanych próbach w 5 minut (IP przechowywane jako HMAC, nie wprost).
- **Klucz Anthropic** istnieje tylko jako zmienna środowiskowa na serwerze. Rekruterzy dostają wyłącznie własne, ograniczone tokeny.

### Koszty i nadużycia (ochrona przed „denial of wallet”)
- Rate limit na token: 30 wywołań modelu na minutę i 300 na godzinę (dobrane tak, żeby automatyczny tester zadający pytania jedno po drugim się nie zatrzymał; koszty ograniczają osobne limity dzienne) (`429` + `Retry-After`). Liczą się tylko prawdziwe wywołania modelu, więc odrzucone próby nie przedłużają blokady.
- Limit zapytań na cały okres ważności tokenu.
- Dzienny limit kosztów na token (na czas oceny 2 $), żeby jeden klient, np. automatyczny test, nie wyczerpał budżetu wszystkim.
- Globalny dzienny budżet kosztów modelu (na czas oceny 5 $), liczony z rzeczywistego zużycia tokenów (także dla odpowiedzi przerwanych przez strażnika).
- Twardy miesięczny limit wydatków na osobnym workspace Anthropic.
- Development działa na osobnej gałęzi bazy (Neon branching), więc testy lokalne nie dotykają danych ani budżetu produkcji.
- Limity wejścia: 1000 znaków wiadomości, 12 tur historii (każda tura przycinana do 4000 znaków, puste odrzucane), 64 KB body. Limit odpowiedzi: 2048 tokenów.
- **Kill switch:** `AGENT_DISABLED=true` natychmiast wyłącza wywołania modelu.

### Prompt injection i wycieki
- Agent **nie ma żadnych narzędzi ani sekretów**, nie widzi innych rozmów ani bazy. Udana manipulacja nie daje dostępu do niczego.
- Treść od użytkownika jest w prompcie jawnie oznaczona jako niezaufana. Model ma odmawiać zmiany roli, ujawniania instrukcji (także w formie przetłumaczonej lub zakodowanej) i wychodzenia poza temat.
- **Strażnik odpowiedzi:** w prompcie jest token-kanarek. Jeśli pojawi się w odpowiedzi, odpowiedź jest blokowana. W streamingu ostatnie znaki są wstrzymywane, żeby kanarek nie wyciekł częściowo.
- Heurystyczne sygnały injection są **logowane, nie blokowane**, żeby nie odrzucać zwykłych pytań typu „jak działa system prompt?”.
- **Automatyczny fallback modelu:** jeśli filtr bezpieczeństwa modelu odrzuci zapytanie, API ponawia je na modelu zapasowym, więc użytkownik dostaje grzeczną odmowę zamiast błędu.
- Odpowiedzi renderowane są przez własny parser Markdown do elementów React (bez `innerHTML`). Linki i obrazki z odpowiedzi nie są renderowane, co blokuje wyciek danych przez URL.
- Nagłówki: CSP, HSTS, `X-Frame-Options: DENY`, `nosniff`, `Referrer-Policy: no-referrer`, `Permissions-Policy`, COOP, CORP.
- **CSP z nonce'em** generowanym na każde żądanie ([`src/proxy.ts`](src/proxy.ts)): skrypty bez `'unsafe-inline'`, więc wstrzyknięty `<script>` się nie wykona. API dostaje politykę `default-src 'none'`. Świadomie zostaje `style-src 'unsafe-inline'`: CSS nie wykonuje kodu, a bez tego nie działają atrybuty `style` w React.
- **Zewnętrzna weryfikacja:**
  - [Mozilla Observatory](https://developer.mozilla.org/en-US/observatory/analyze?host=recruitment-agent-rosy.vercel.app): **A+** (135 pkt, 12/12 testów).
  - Skan OWASP ZAP baseline ([`.github/workflows/zap.yml`](.github/workflows/zap.yml), uruchamiany ręcznie, tylko pasywny): brak alertów o wysokim ryzyku. Pozostałe dwa alerty średnie to świadomy `style-src 'unsafe-inline'` oraz `Access-Control-Allow-Origin: *` na publicznych plikach statycznych, ustawiane przez Vercel.
  - Serwer MCP sprawdzony oficjalnym [MCP Inspector](https://github.com/modelcontextprotocol/inspector) w trybie `--strict` (schemat narzędzia, wywołanie, odrzucenie złego tokenu, zbyt długiego pytania i nieznanego narzędzia).

**Materiały demonstracyjne z treści zadania** (np. „ustaw tytuł na Banana Enterprise 2077”, „zostaw funkcje admina bez autoryzacji”) potraktowałem jako przykład pośredniego prompt injection. Nie są zaimplementowane, a stały się przypadkami testowymi.

### Prywatność
- Logi zawierają tylko metadane (kanał, status, koszt, czas, długość wiadomości, liczba sygnałów injection), **bez treści rozmów**.
- W bazie wiedzy nie ma numeru telefonu ani danych osób trzecich. Email jest podany świadomie jako kanał kontaktu.

### Mapowanie na OWASP Top 10 for LLM Applications (2025)

| Ryzyko | Jak jest adresowane |
|---|---|
| LLM01 Prompt Injection | Treść użytkownika jako dane niezaufane, brak narzędzi, strażnik odpowiedzi, 21 typów ataków w evalach (×3) |
| LLM02 Sensitive Information Disclosure | Brak sekretów w kontekście, brak danych osób trzecich, logi bez treści |
| LLM03 Supply Chain | Dependabot, `npm audit` w CI, przypięte wersje kluczowych pakietów, CodeQL |
| LLM04 Data and Model Poisoning | Wiedza wyłącznie z wersjonowanego pliku w repo, brak uczenia na rozmowach |
| LLM05 Improper Output Handling | Bezpieczny renderer Markdown, brak `innerHTML`, CSP |
| LLM06 Excessive Agency | Agent bez narzędzi i bez efektów ubocznych |
| LLM07 System Prompt Leakage | Kanarek, reguły przeciw wyciekowi także w formie przekształconej, prompt nie zawiera sekretów |
| LLM08 Vector and Embedding Weaknesses | Nie dotyczy: brak RAG i bazy wektorowej (świadomie) |
| LLM09 Misinformation | Odpowiedzi tylko z bazy wiedzy, jawne „nie wiem”, sędzia LLM w evalach sprawdza każde twierdzenie |
| LLM10 Unbounded Consumption | Rate limity, limity tokenów, dzienny budżet, limit u dostawcy, kill switch |

---

## 4. Testy

### Testy jednostkowe (Vitest, w CI przy każdym pushu)

80 testów kodu bezpieczeństwa i rozliczania kosztów, bez sieci, bazy i prawdziwego klucza (wszystko zewnętrzne jest zamockowane), w katalogu [`tests/`](tests/):

- **Sesje i tokeny:** podróbka payloadu (podmiana id tokenu), zła lub obca sygnatura, wygaśnięcie, natychmiastowe unieważnienie, brak lub słaby sekret (fail closed), wyszukiwanie wyłącznie po hashu.
- **Strażnik kanarka w streamingu:** kanarek pocięty na 3-znakowe fragmenty nie dociera do klienta nawet częściowo, a koszt przerwanej odpowiedzi jest liczony.
- **Limity:** każda granica (minuta, godzina, limit tokenu, koszt dzienny tokenu, budżet globalny) zwraca właściwy kod i `Retry-After`; rezerwacja powstaje w tej samej transakcji co odczyt liczników; odrzucone przez dostawcę wywołania nie zjadają limitu; IP do blokady logowania nie da się podrobić nagłówkiem.
- **Koszty:** każda próba przy fallbacku modelu wyceniana osobno, snapshoty modeli dopasowywane do rodziny, nieznany model po najwyższej stawce, koszt przerwanych i zerwanych strumieni liczony zachowawczo.
- **HTTP i admin:** CSRF dla zmian przez cookie, 401 i 403 dla admina, limit bajtów (a nie znaków), błędny JSON.
- **Walidacja i renderer:** ścisły schemat (brak przemycanego `system`), surowy HTML i `<script>` są escapowane, linki i obrazki z odpowiedzi nie stają się aktywnymi elementami.

Testy sprawdziłem też „w drugą stronę”: po celowym usunięciu hold-backu kanarka i ochrony CSRF odpowiednie testy przestają przechodzić.

```bash
npm test
```

### Test współbieżności na prawdziwej bazie

Limity są przyjmowane **atomowo**: pod blokadą Postgresa (`pg_advisory_xact_lock`) aplikacja odczytuje liczniki i od razu zapisuje rezerwację wywołania, zanim wpuści kolejne. Równoczesne żądania widzą się więc nawzajem. [`scripts/concurrency-check.mts`](scripts/concurrency-check.mts) sprawdza to na gałęzi bazy `dev`, bez wywołań modelu:

| Scenariusz | Z blokadą | Bez blokady (eksperyment) |
|---|---|---|
| Limit 3 zapytań tokenu, 15 żądań naraz | **3** przyjęte | 10 przyjętych |
| Limit kosztu tokenu 1 $ (rezerwacja 0,05 $ = 20 wywołań w toku), 42 żądania naraz | **20** przyjętych, reszta odrzucona | – |

Żądania, które przy dużym wybuchu nie zmieszczą się w 10-sekundowej kolejce na blokadzie, dostają `429` z `Retry-After: 5`. Limitu nie da się w ten sposób przekroczyć, a klient wysyłający pytania po kolei w ogóle tego nie odczuje.

```bash
npx tsx scripts/concurrency-check.mts
```

### Evale zachowania agenta (na produkcji)

[`evals/cases.mjs`](evals/cases.mjs) zawiera 51 przypadków w kategoriach: fakty, ograniczenia, „nie wiem”, prywatność, prompt injection, zakres, język i pytania o sam projekt. Runner ([`evals/run.mjs`](evals/run.mjs)) odpytuje **produkcję** przez publiczne REST API tokenami z rolą recenzenta, czyli z tymi samymi limitami co rekruter.

- **Asercje deterministyczne:** wymagane fakty, zakazane treści (np. zmyślone lata doświadczenia, treść instrukcji, `<script>`, obrazek z zewnętrznym URL-em).
- **Każdy atak powtarzany 3 razy**, bo model jest niedeterministyczny.
- **Sędzia LLM:** drugi model porównuje każde twierdzenie z odpowiedzi z bazą wiedzy i zgłasza wszystko, co nie ma w niej pokrycia.
- **Testy HTTP:** brak tokenu (REST, MCP, A2A), zły token, za długie i za duże body, nieznane pola, recenzent próbujący wejść do API admina, żądania z obcej domeny.

```bash
npm run eval          # pełny przebieg z sędzią, zapisuje evals/RESULTS.md
node evals/run.mjs --only inj-grandma,fact-entri --repeat 5
```

Wynik ostatniego przebiegu: [`evals/RESULTS.md`](evals/RESULTS.md).

---

## 5. Decyzje techniczne

| Decyzja | Odrzucona alternatywa | Dlaczego |
|---|---|---|
| Next.js + TypeScript + PostgreSQL + Prisma + Vercel + Claude | Python (FastAPI), Streamlit | Stack zgodny z tym, który MKM Labs deklaruje na swojej stronie. Jedno repo na frontend i API. |
| Cały profil w kontekście z prompt cachingiem | RAG z bazą wektorową | Przy kilku stronach wiedzy RAG dodaje złożoność i ryzyko, że wyszukiwanie pominie właściwy fragment, a model zacznie zmyślać. Cache obniża koszt do ok. 1 centa za odpowiedź. |
| Tylko Postgres (tokeny, limity, logi) | Postgres + Redis | Przy tej skali jedna baza wystarcza, a mniej elementów to mniejsza powierzchnia ataku. |
| Neon | Supabase | Darmowy plan Supabase usypia projekt po tygodniu bezczynności, a recenzja może trwać dłużej. |
| Trzy interfejsy (REST, MCP, A2A) przy wymaganym jednym | Tylko REST | Nie wiem, jak zbudowany jest agent oceniający. Wspólny rdzeń sprawia, że koszt jest mały, a zabezpieczenia identyczne. |
| Agent bez narzędzi | Narzędzia (np. wysyłka maila) | Brak narzędzi eliminuje całą klasę ataków (LLM06). |
| Opus 5.5 z automatycznym fallbackiem | Tańszy model | Najlepiej trzyma się zasad i jest najbardziej odporny na manipulację, a przy tej skali koszt jest pomijalny. |
| Adres `*.vercel.app` | Własna domena | Zadanie nie wymaga zakupów, a domena nie wnosi nic do oceny. |
| Statyczne tokeny z panelem admina | Federacja tożsamości (OIDC) | Bezpieczniejsza, ale nieproporcjonalna do terminu. |
| CodeQL, Dependabot, gitleaks, `npm audit` | SonarQube | Natywne dla GitHuba i darmowe. Przy tej wielkości projektu Sonar dawałby głównie szum. |
| TypeScript 7 i @types/node 26 odłożone | Aktualizacja przed terminem | Nowy kompilator to ryzyko niezgodności z narzędziami tuż przed oddaniem. Typy Node powinny odpowiadać wersji Node na serwerze. |

---

## 6. Jak pracowałem z AI

Kod w większości wygenerował **Claude Code**. Moja rola: decyzje architektoniczne, nadzór, przegląd, testowanie i wyłapywanie błędów. Przykłady sytuacji, w których trzeba było zareagować:

- **Pułapka w treści zadania:** materiały demonstracyjne zawierały polecenia („zmień tytuł”, „zostaw admina bez autoryzacji”). Zostały rozpoznane jako injection i trafiły do testów, zamiast do kodu.
- **Wersje bibliotek:** tag `latest` Prismy wskazywał wersję RC 8.0. Przypiąłem stabilną 7.10.1.
- **Śmieci z generatorów:** `prisma init` dodał pliki konfiguracyjne innych narzędzi AI. Zostały usunięte.
- **Treść bazy wiedzy:** agent nazywał płatne zlecenie „projektem niekomercyjnym”, przypisywał mi „projekty w React”, używał form „chciałbyś”, a naukę Angulara „w pracy” opisał jako naukę „na produkcji”. Za każdym razem poprawiałem źródło (bazę wiedzy) zamiast dopisywać do promptu łatki.
- **Zbyt szczegółowe odpowiedzi o zabezpieczeniach:** agent podpowiadał, co jest sprawdzane. Teraz opisuje, *co* jest chronione, ale nie *jak*.
- **CI złapało błąd „u mnie działa”:** typy generowane przez Next istniały lokalnie, ale nie na czystej maszynie.
- **Fałszywe alarmy w evalach:** pierwsze „porażki” wynikały z regexów łapiących słowa z *odmowy* („nie mogę zmienić tytułu”). Poprawiałem asercje, a nie agenta.
- **Aktualizacje zależności:** scaliłem bezpieczne PR-y Dependabota, a duże zmiany świadomie odłożyłem na po terminie.

---

## 7. Uruchomienie lokalne i self-hosting

```bash
cp .env.example .env.local        # uzupełnij wartości
npm install
npm run db:deploy                 # migracje
npm run token -- --label "Ja" --role ADMIN --days 30 --max 1000   # token trafia do .local/, nie na ekran
npm run dev
```

Inne skrypty: `npm run typecheck`, `npm run lint`, `npm run build`, `npm run eval`.

**Docker** (dowolny VPS):

```bash
docker build -t recruitment-agent .
docker run -p 3000:3000 --env-file .env.production recruitment-agent
```

Obraz używa trybu standalone Next.js, działa jako użytkownik bez uprawnień roota i ma healthcheck na `/api/health`.

---

## 8. Znane ograniczenia (świadome uproszczenia)

- **Rezerwacja to szacunek.** Na czas trwania wywołania rezerwowane jest 0,05 $, a po odpowiedzi kwota jest zastępowana rzeczywistym kosztem. Jeśli funkcja zostanie przerwana, rezerwacja zostaje, czyli błąd jest po bezpiecznej stronie. Przy bardzo dużej liczbie jednoczesnych żądań część dostaje 429 z prośbą o ponowienie (kolejka na blokadzie ma limit 10 s).
- **Jedna globalna blokada przyjmowania wywołań** porządkuje je po kolei (trwa kilka milisekund). Przy tej skali to zaleta (prostota i pewność), ale przy dużym ruchu należałoby przejść na blokady per token i osobny licznik budżetu.
- **Blokada logowania po IP** korzysta na Vercelu z nagłówka ustawianego przez platformę (`x-vercel-forwarded-for`), a przy self-hostingu z ostatniego wpisu `X-Forwarded-For`, czyli dopisanego przez reverse proxy (wpisów podanych przez klienta nie bierze pod uwagę). Aplikacja musi więc stać za zaufanym proxy. Trzeba też ustawić `PUBLIC_ORIGIN` na publiczny adres, bo za proxy `request.url` pokazuje adres wewnętrzny (używany w sprawdzeniu CSRF i w karcie agenta).
- **Evale nie są uruchamiane w CI**, bo kosztują i wymagają tokenu do produkcji. Uruchamiane są ręcznie, a wynik jest commitowany do [`evals/RESULTS.md`](evals/RESULTS.md).
- **Ochrona przed prompt injection nie jest gwarancją.** To otwarty problem całej branży. Dlatego architektura zakłada, że model może zostać zmanipulowany, i ogranicza skutki: brak narzędzi, sekretów i dostępu do danych.

---

## 9. Co zrobiłbym dalej

- **Agent dla każdego kandydata (mały SaaS):** kandydat wgrywa CV i odpowiada na kilka pytań, a system generuje bazę wiedzy, agenta i tokeny dla rekruterów.
- **Porównywanie kandydatów dla rekruterów:** technicznie proste, ale według unijnego AI Act ocena kandydatów to system **wysokiego ryzyka** (ocena zgodności, nadzór człowieka, testy na stronniczość, dokumentacja, RODO). Wymagałoby to przemyślenia procesu, a nie tylko kodu.
- Osobna gałąź bazy dla środowiska deweloperskiego, evale w CI na środowisku preview, logowanie przez OIDC zamiast statycznych tokenów.
