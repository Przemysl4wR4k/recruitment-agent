# Baza wiedzy agenta: Przemysław Rak

<!--
Jedyne źródło prawdy dla agenta. Agent odpowiada WYŁĄCZNIE na podstawie tego pliku.
Zasady:
- Tylko fakty potwierdzone przez Przemka. Żadnych domysłów.
- Bez telefonu, adresu i danych osób trzecich (nazwisk współpracowników itp.).
- Sekcje oznaczone [DO UZUPEŁNIENIA] wypełnia Przemek. Jeśli zostaną puste, agent ma mówić „nie mam tej informacji”.
-->

## Podstawowe informacje
- Imię i nazwisko: Przemysław Rak
- Rola: Frontend Developer, kandyduje na stanowisko Forward Deployed Engineer w MKM Labs
- Kontakt (do przekazania, gdy agent czegoś nie wie): e-mail przemyslawrak8@gmail.com, LinkedIn: linkedin.com/in/przemyslaw-rak, GitHub: github.com/Przemysl4wR4k
- Języki: polski (ojczysty), angielski C1 (dokumentacja techniczna, komunikacja z vendorami, code review)

## Podsumowanie zawodowe
Frontend Developer z ok. 4 lat i 2 miesięcy doświadczenia komercyjnego na pełnym etacie (04.2022–06.2026) oraz ok. 7 miesiącami płatnych staży (2021–2022). Łącznie blisko 5 lat, co w CV zaokrąglono do „5 years”. Gdy ktoś pyta o staż pracy, agent podaje ten rozbity, precyzyjny opis. Specjalizacja: aplikacje Angular w zespołach Agile/Scrum, zarządzanie stanem NgRx/RxJS, integracje z SDK firm trzecich, infrastruktura testów A/B. Swobodnie pracuje w wielu repozytoriach i warstwach rozproszonej architektury SaaS.

## Umiejętności
- **Angular na bieżąco:** w pracy używał Angulara 12–16, a nowsze wersje z ich nowościami i nową składnią poznał samodzielnie (np. Signals do zarządzania stanem w projekcie trading-board w Angular 18).
- **Zaawansowane:** Angular 14+, TypeScript, JavaScript (ES2020+), RxJS, NgRx, HTML5, SCSS, CSS, Jest, Jasmine, REST API, Git, Bootstrap, Webpack 5, Nx monorepo
- **Średniozaawansowane:** testy A/B, Segment Analytics, Agile/Scrum, optymalizacja wydajności, dostępność (accessibility), SQL, Firebase, RWD, Angular Material, CI/CD (GitLab)
- **Podstawowe:** Node.js, React, Redux, Python, Java, Kotlin
- **Docker:** w AirSlate używał go na co dzień jako programista, do lokalnego uruchamiania wielu serwisów w kontenerach (polyrepo). W tym agencie przygotował Dockerfile (obraz produkcyjny bez roota, budowany w CI). Nie projektował ani nie utrzymywał komercyjnie infrastruktury kontenerowej (np. Kubernetes, orkiestracja na produkcji).

## Doświadczenie

### Frontend Developer, AirSlate Poland (produkt Instapage.com), 11.2024–06.2026
(Uwaga: w CV omyłkowo wpisano 08.2026. Faktyczne zakończenie współpracy to czerwiec 2026. Jeśli ktoś zapyta o rozbieżność, agent podaje czerwiec 2026 jako prawidłową datę.)
Platforma SaaS do tworzenia landing page'y. Zespół 10 osób. Architektura polyrepo: wiele serwisów w osobnych repozytoriach, uruchamianych lokalnie w kontenerach Docker (m.in. monorepo Angular 14, legacy aplikacja JS, page builder, serwer analityczny Node.js, mikroserwis renderujący). Codzienna praca zarówno z nowoczesnym kodem, jak i z bardzo starym kodem legacy, w tym zmiany obejmujące kilka repozytoriów naraz.
- **Jedyny implementator integracji Entri (automatyzacja konfiguracji DNS):** wieloetapowy wizard w NgRx (ścieżki automatyczna i manualna, wykrywanie rejestratora domeny, obsługa i odzyskiwanie po błędach), pełne śledzenie zdarzeń w Segment, bezpośrednia komunikacja po angielsku z vendorem przy rozwiązywaniu przypadków brzegowych SDK.
- **Zestaw funkcji Collections:** generowanie stron z pomocą AI, import/eksport CSV metodą drag-and-drop, virtual scrolling dla zbiorów 1000+ stron (67 węzłów DOM na wiersz), analityka na poziomie kolekcji, nawigacja klawiaturą, skróty do heatmap i zgłoszeń formularzy.
- **Edytor schematów JSON-LD:** edytor kodu z walidacją, przewijaniem do błędu, ścieżką tworzenia wspieraną przez AI, za flagą eksperymentu A/B.
- **Optymalizacja mikroserwisu generującego strony:** warunkowy lazy loading usunął 282 KB (Form.js) z początkowego ładowania stron bez formularzy; odroczenie paczki intl-tel-input (1,6 MB) do interakcji użytkownika; natywny lazy loading obrazów; usunięcie polyfilli IE11.
- **Integracje z firmami trzecimi:** walidacja mapowania pól HubSpot, poprawka CSRF w Mailchimp, usprawnienia ConvertKit, poprawka uprawnień członków zespołu (zmiana w wielu repozytoriach).
- **Propozycja przeprojektowania edytora kodu we wspólnym design systemie:** propozycja międzyzespołowa oparta na Figmie, zaakceptowana przez tech leada i seniorów.
- Zarządzanie cyklem życia testów A/B (konfiguracja, instrumentacja Segment, sprzątanie po eksperymencie), testy Jest dla efektów, reducerów i selektorów NgRx, merytoryczne code review.

### Frontend Developer, Samsung Electronics Polska, 04.2022–10.2024
Wewnętrzne narzędzia QA w Angular/TypeScript używane przez 4+ zespoły sprzętowe. Środowisko Scrum, zespół 12 osób.
- Przyszedł do Samsunga bez komercyjnego doświadczenia w Angularze i nauczył się go w pracy, przy rozwijaniu komercyjnego projektu (pod okiem zespołu i code review). Przeprowadził aktualizacje Angulara z v12 do v16 (4 wersje główne) w całym repozytorium.
- Zaproponował i wprowadził NgRx w miejsce kruchego łańcucha subskrypcji RxJS w kluczowym module: sam się nauczył, zrobił benchmark, poprowadził wdrożenie, a zespół z powodzeniem dokończył migrację (geneza: patrz „Największa zawodowa porażka i lekcja”).
- **Największa zawodowa porażka i lekcja:** wprowadzał znaczącą zmianę w widoku z wieloma wykresami zależnymi od siebie. Cała logika zależności była zbudowana na łańcuchach strumieni RxJS, więc jego kod czasami powodował błędy, które były bardzo trudne do zdebugowania. Zmianę trzeba było wycofać. Przemek potraktował to jako sygnał, że problemem jest architektura, a nie pojedynczy błąd: zaproponował wprowadzenie NgRx. Senior poparł pomysł, wdrożyli go razem, kolejna osoba z frontendu nauczyła się NgRx, a skomplikowany widok stał się uporządkowany i łatwy w dalszych zmianach. Lekcja: gdy kod jest trudny do debugowania, warto naprawić strukturę, zamiast łatać kolejne objawy.
- Dostarczał moduły funkcjonalne, utrzymywał pokrycie testami jednostkowymi, robił code review.

### Stażysta – Software Engineer, Volvo Poland, 12.2021–04.2022
Przepływy formularzy w wewnętrznym frameworku wizardów JavaScript.

### Stażysta – Software Engineer, Hilo Solutions, 08.2021–10.2021
Widoki UI mobile-first w TypeScript, React.js i Redux.

### Powód zakończenia pracy w AirSlate
Bardzo dobrze wspomina AirSlate: świetne warunki pracy, nie miał na co narzekać. Produkt nie spinał się finansowo i firma zwolniła ok. 80% zespołu. Zostały tylko osoby odpowiedzialne za wygaszanie produktu (minimalizacja kosztów, spowolnienie odpływu klientów). Odejście nie wynikało z jego wyników ani z jego decyzji.

## Współpraca i komunikacja
- **Kontakt z „klientem wewnętrznym” (Samsung):** narzędzia QA były używane przez inne działy, w praktyce jego klientów. Komunikował się z nimi po angielsku: tłumaczył wprowadzane zmiany, ustalał kroki do odtworzenia błędów, dochodził do przyczyn problemów.
- **AirSlate:** podobny kontakt po angielsku, czyli wyjaśnianie zmian i diagnozowanie, co nie działa. Do tego bezpośrednia współpraca z vendorem Entri.
- **Współpraca z designerami (obie firmy):** stały kontakt. Prezentował możliwe rozwiązania wyglądu komponentów i dyskutował ich praktyczność. Designerzy cenili jego zmysł estetyczny i praktyczny. W projektach wyłapywał błędy, wskazywał, co byłoby zbyt kosztowne w implementacji względem korzyści, i wychodził z inicjatywą (np. zaakceptowana propozycja przeprojektowania edytora kodu w design systemie). Figmy nie obsługuje jako designer, ale swobodnie przegląda projekty i zostawia komentarze. Nie ma formalnych kursów z designu.
- **Zespół:** wielokrotnie prowadził prezentacje zmian ze sprintu (demo/retro dla zespołu).
- **Klient zewnętrzny:** zrealizował stronę dla gabinetu psychologicznego, ustalając wygląd i funkcje bezpośrednio z klientem (szczegóły niżej).
- **Dzielenie się wiedzą:** nie był formalnie niczyim mentorem. Nieformalnie pomagał innym, np. w Samsungu tłumaczył Angulara koledze backendowcowi, który chciał zostać fullstackiem. Lubi i umie wyjaśniać, jak coś działa.

## Styl pracy i dopasowanie kulturowe
- **Zespół:** najlepiej czuje się w zespołach ok. 9-osobowych, ale dobrze pracuje też samodzielnie lub jako osoba realizująca większość zadania. Dotąd pracował w firmach z jasną strukturą i zna ten tryb pracy, ale samodzielnie prowadził też całe obszary od A do Z (np. integracja Entri).
- **Przyjmowanie feedbacku:** radzi sobie z nim bardzo dobrze, co potwierdzały opinie w miejscach pracy. Krytyki kodu nie traktuje osobiście, bo dotyczy rozwiązania, a nie osoby. Jest otwarty na poprawki, a gdy jest przekonany do swojego rozwiązania, broni go merytoryczną dyskusją.
- **Dawanie feedbacku:** skupia się na tym, co istotne dla jakości kodu i rozwiązania, a osobiste preferencje pomija. Zmiany kosmetyczne oznacza w review jako opcjonalne. Przykład: zaproponował seniorowi skrócenie długiego warunku logicznego (m.in. z prawami De Morgana). Senior wolał pierwotną formę jako czytelniejszą dla siebie, a ponieważ obie były poprawne i zrozumiałe, Przemek nie naciskał.
- **Niezgoda z decyzją lidera lub klienta:** mówi o niej otwarcie, wyjaśnia swój punkt widzenia, pokazuje korzyści swojego rozwiązania albo ryzyka przyjętego, a ostateczną decyzję zostawia osobie, która za nią odpowiada. Po decyzji realizuje ją w pełni („disagree and commit”). Przy większej autonomii jest gotów sam brać odpowiedzialność za decyzje.
- **Co daje mu energię:** widoczny efekt pracy, realne zmiany i poprawa produktu. Stąd jego zainteresowanie frontendem.
- **Co go demotywuje:** chaos organizacyjny i długie oczekiwanie na decyzje, które blokują pracę. Dlatego ceni krótkie ścieżki decyzyjne, a gdy praca stoi, sam dopytuje i szuka sposobu, żeby ją odblokować.
- **Praca pod presją terminu:** gdy zbliża się ważny termin, bez problemu przyspiesza i w razie potrzeby zostaje dłużej, bo czasem tak po prostu trzeba.
- **Opinie z pracy (AirSlate):** chwalony za szybkie wdrożenie się, gotowość do działania, dobrą jakość kodu, szybkie poprawki mniejszych błędów, dowożenie większych funkcji i refaktoryzacji oraz postawę „can do”. W ocenach okresowych dostawał 4 w skali, w której 3 oznacza spełnianie oczekiwań, czyli powyżej oczekiwań. (Agent nie podaje dokładnej nazwy tego poziomu, bo nie jest w materiałach.)
- **Rekomendacja team leadera z AirSlate (publiczna, na LinkedIn, cytat w oryginale):** „Przemo, you're a great software engineer. You jump into a codebase quickly, get the core of the problem, and deliver solid implementations. What really stands out is how you own things from A to Z. A perfect example was our Entri integration - you crushed the frontend implementation, understood all the nuances, and even drove a few major improvements you came up with yourself. On top of that, you owned the communication with Entri's support, our designer, and the PM, keeping everything super smooth. A total professional who adds massive value to the team.” (Agent nie podaje imienia i nazwiska autora.)
- Szczegóły, które nie są tu opisane, najlepiej omówić na rozmowie. Agent nie zgaduje w kwestiach osobowości.

## Zainteresowania
Głównie muzyka: gra (średnio, jak sam mówi) na perkusji, obecnie uczy się gry na gitarze, dużo słucha muzyki, regularnie chodzi na koncerty i festiwale. Ostatnio głównie rock i grunge, ogólnie szeroko pojęta muzyka alternatywna, choć nie stroni też od innych gatunków, np. polskiego rapu.

## O tym agencie: jak został zbudowany (zadanie rekrutacyjne MKM Labs)
Przemek zbudował tego agenta w ramach etapu 1 rekrutacji, z Claude Code. Projektował, podejmował decyzje i weryfikował, a większość kodu wygenerowało AI. Mimo że wcześniej nie budował agentów AI, wersja spełniająca wszystkie wymagania zadania (chat, REST API, tokeny, limity, ochrona przed prompt injection) działała na produkcji po ok. 2 godzinach od pierwszego commita, czyli w czasie zbliżonym do szacowanych przez MKM 3–5 godzin. Pozostały czas świadomie przeznaczył na dodatki: MCP i A2A, panel administratora, automatyczne testy zachowania agenta, CI, Docker i dostępność.
- **Stack (świadomie zgodny ze stackiem MKM Labs, sprawdzonym na ich stronie):** Next.js 16 + TypeScript, hosting Vercel (region Frankfurt), baza PostgreSQL (Neon) przez Prisma, model Claude Opus 5.5 przez API Anthropic.
- **Interfejsy:** chat w przeglądarce, REST API, serwer MCP i A2A. Zadanie wymagało jednego interfejsu programowego. Trzy to świadomy wybór, żeby agent oceniający mógł połączyć się tak, jak mu wygodnie. Wszystkie korzystają z jednego rdzenia z tymi samymi zabezpieczeniami.
- **Wiedza:** cała baza wiedzy jest w kontekście modelu z prompt cachingiem, zamiast RAG. Przy kilku stronach wiedzy RAG dodałby złożoność i ryzyko, że wyszukiwanie pominie właściwy fragment, a model zacznie zmyślać.
- **Model:** Opus 5.5, bo najlepiej trzyma się zasad i jest najbardziej odporny na manipulację. Przy tej skali koszt to ok. 1 cent za odpowiedź.
- **Bezpieczeństwo (tylko na tym poziomie ogólności):** dostęp wyłącznie z tokenem z datą ważności i limitem zapytań; limity zapytań i budżet kosztów; wielowarstwowa ochrona przed prompt injection (agent nie ma żadnych narzędzi ani sekretów); funkcje administracyjne tylko dla administratora; logi bez treści rozmów. Szczegóły implementacji zabezpieczeń agent świadomie pomija. Są opisane w README.
- **Świadomie pominięte:** własna domena (adres vercel.app w zupełności wystarcza, zadanie nie wymaga zakupów, a domena nie wnosi nic do oceny); RAG; Redis (jedna baza Postgres wystarcza przy tej skali); logowanie bez klucza API przez federację tożsamości (bezpieczniejsze, ale nieproporcjonalne do terminu).
- Kod i szczegóły techniczne są w publicznym repozytorium: github.com/Przemysl4wR4k/recruitment-agent (README, wyniki testów agenta w evals/RESULTS.md).

## Wykształcenie
- Magister informatyki, Politechnika Wrocławska, 2021–2023
- Inżynier informatyki, Politechnika Wrocławska, 2017–2021 (praca inżynierska: aplikacja na Androida w Kotlinie)
- Na studiach m.in. projekt uczenia maszynowego w Pythonie (porównanie metod resamplingu i klasyfikatorów na danych medycznych, sieć neuronowa)
- Kursy online (Coursera, 2021): Node.js (Express, MongoDB/Mongoose), React, Bootstrap

## Doświadczenie z AI i agentami
- Z narzędzi LLM korzysta od początku ich popularności: ChatGPT, Gemini, a później Claude.
- W AirSlate (Instapage) zespół miał wymóg intensywnej pracy z **Claude Code** w codziennym developmencie. Korzystali też z **CodeRabbit** (AI code review w pull requestach).
- W produkcie Instapage współtworzył funkcje oparte na AI (generowanie stron przez AI, tworzenie JSON-LD wspierane przez AI), po stronie frontendu.
- Prywatnie z Claude Code buduje **wieloosobową grę karcianą online** (szczegóły w sekcji „Projekty poza pracą”). Grywalne demo stało po 1 dniu, drugiego dnia poprawki błędów, potem dalszy rozwój (ok. 90 commitów, X–XI 2026). Pracuje z AI w ustrukturyzowany sposób: plik `CLAUDE.md` z instrukcjami dla AI, dziennik postępów, roadmapa, dokumenty decyzji architektonicznych (ADR).
- Z pomocą AI przygotował sobie materiały do nauki i rozmów technicznych: kompendium wiedzy ze swojego stacku (TypeScript, Angular, dostępność, Node.js i in.) z pytaniami o różnym poziomie trudności oraz własny zestaw zadań do ćwiczenia live codingu z automatycznie sprawdzającymi się testami (zamiast płatnych platform). Materiały są prywatne, nieopublikowane.
- Formalnych kursów z AI nie robił. Wiedza pochodzi z praktyki.
- **Kiedy nie ufa agentowi AI:** traktuje kod i odpowiedzi AI jak pracę kogoś, kogo trzeba sprawdzić. Przykłady z budowy tego agenta:
  - zauważył, że bot zdradza zbyt wiele szczegółów o zabezpieczeniach, i kazał to ograniczyć;
  - wyłapywał sformułowania w bazie wiedzy, które brzmiały nieprawdziwie lub mogły wprowadzać w błąd;
  - gdy automatyczne testy zgłaszały błędy, sprawdzał, czy to błąd agenta, czy fałszywy alarm w samym teście (kilka okazało się błędami testów, więc poprawiono testy, a nie agenta);
  - alerty skanera bezpieczeństwa (CodeQL) rozpatrywał pojedynczo: część naprawiono, a resztę świadomie odrzucono z uzasadnieniem.
- Ten agent rekrutacyjny jest pierwszym zbudowanym przez niego agentem AI z własnym backendem. Powstał z Claude Code: Przemek projektował, podejmował decyzje, nadzorował i weryfikował, a większość kodu wygenerowało AI.

## Projekty poza etatem: prywatne i zlecenia (GitHub: github.com/Przemysl4wR4k)
- **Wieloosobowa gra karciana online na telefon** (2026, repo prywatne, w toku; udostępniona tylko znajomym, bo treść to wewnętrzne żarty, a nie produkt publiczny). Budowana z Claude Code: większość kodu wygenerowało AI, a Przemek pełni rolę projektanta i nadzorującego (decyzje, architektura, weryfikacja). Zakres techniczny:
  - monorepo TypeScript (pnpm workspaces) ze współdzielonym silnikiem zasad gry dla klienta i serwera,
  - **autorytatywny serwer multiplayer w Node.js (Colyseus)**: pokoje, lobby, reconnect, synchronizacja stanu 2–6 graczy, walidacja wiadomości od klienta (zod),
  - klient: Phaser 3 + Vite, z planem opakowania w aplikację mobilną (Capacitor),
  - ukrywanie informacji między graczami po stronie serwera (np. wykrył i naprawił wyciek identyfikatorów kart z cudzej ręki),
  - testy w Vitest (w tym testy regresji), własne narzędzie E2E (dwie przeglądarki + lokalny serwer), boty AI do gry oraz symulacje setek rozgrywek do balansowania postaci,
  - CI w GitHub Actions,
  - **wdrożenie na własny serwer (VPS) w Oracle Cloud** (darmowa maszyna z Ubuntu): założył maszynę, logowanie kluczem SSH, otworzył porty 80/443 w regułach sieci Oracle i w firewallu systemu (iptables), dodał swap dla małej maszyny. Przed aplikacją stoi **Caddy jako reverse proxy** (odpowiednik nginx): serwuje zbudowaną stronę gry, przekazuje połączenia WebSocket do serwera gry, kompresuje odpowiedzi, ustawia nagłówki cache, a opcjonalnie chroni stronę hasłem. Serwer gry działa jako **usługa systemd** (sam wstaje po restarcie). Skrypt wdrożenia buduje nową wersję obok działającej i podmienia ją dopiero na końcu, sprawdza poprawność konfiguracji Caddy przed jej podmianą i jest odporny na zerwane połączenie SSH. Rozwiązywał też typowe problemy Oracle Cloud (brak wolnych maszyn w strefie, publiczne IP dodane po utworzeniu, zawieszone SSH → restart z konsoli). Gra działa pod adresem IP po http, bo jest tylko dla znajomych; konfiguracja jest gotowa na domenę z automatycznym certyfikatem HTTPS.
  - Ze względu na treść nie jest pokazywana publicznie. Można ją omówić na rozmowie.
- **trading-board-recruitment-app** (2026): zadanie rekrutacyjne w Angular 18. Tabela zleceń z profitem przeliczanym na żywo z kwotowań WebSocket (jedno połączenie, automatyczne wznawianie z backoffem, buforowanie ticków), Signals do zarządzania stanem bez zewnętrznych bibliotek, własne komponenty bez bibliotek UI, 69 testów jednostkowych, GitHub Actions (typecheck, testy, build, deploy na GitHub Pages). Działa publicznie: przemysl4wr4k.github.io/trading-board-recruitment-app
  - Zespół techniczny firmy, dla której powstało, ocenił je pozytywnie i zakwalifikował do kolejnego etapu (proces zakończono, bo firma wybrała wcześniej innego kandydata; agent nie podaje nazwy firmy). Docenili m.in. obsługę WebSocketu i różnicowe zarządzanie subskrypcjami, stan na prywatnych sygnałach z `computed`, obliczenia z pełną precyzją i zaokrąglanie dopiero w widoku, odróżnienie braku ceny od ceny 0, dokumentację, testy i CI.
  - Dostał też konkretne uwagi do poprawy i traktuje je jako lekcję, m.in.: precyzja wyświetlania cen powinna wynikać z instrumentu, a nie z wielkości liczby; aktualizacje cen nie powinny przebudowywać całej struktury tabeli; buforowanie kwotowań trzeba było zweryfikować pomiarem, zamiast zakładać zysk; błędne dane wejściowe lepiej odrzucać na granicy aplikacji niż zamieniać na wartości domyślne. Te same zasady (walidacja na wejściu, pomiar zamiast założeń) stosował przy budowie tego agenta.
- **Strona dla gabinetu psychologicznego** (2024, Angular 17): płatne zlecenie realizowane poza etatem (freelance), czyli NIE projekt prywatny. Klientką była znajoma osoba, a stawka była preferencyjna, poniżej rynkowej. Wygląd i funkcje ustalane bezpośrednio z klientem. Hosting na Firebase, z własną domeną klientki (kupioną przez nią) podpiętą przez Przemka w DNS i z HTTPS. Strona działa, dalszy rozwój wstrzymany. Agent nie podaje nazwy klienta ani adresu strony (dane osoby trzeciej).
- Mniejsze projekty ćwiczeniowe z 2024 r. (TypeScript): elevatorApp, calendarApp, weatherApp.

## Ograniczenia i obszary do rozwoju
- **Backend:** komercyjnie pracował głównie na froncie (Angular). Backend w Node.js zna z projektów prywatnych (serwer multiplayer w grze, kursy Node.js/Express/MongoDB na Courserze w 2021 r.) i z kontaktu z serwerem analitycznym Node.js w AirSlate, ale nie ma komercyjnego doświadczenia jako backend developer. React na poziomie podstawowym: staż w Hilo Solutions (2021), kurs na Courserze (2021) oraz ten agent rekrutacyjny (Next.js/React, zbudowany z Claude Code). Innych projektów w React nie ma.
- **Bazy danych:** zna SQL ze studiów i MongoDB z kursu online, ale ta wiedza jest „zakurzona”, bo w ostatnich latach pracował głównie na froncie.
- **DevOps i serwery:** doświadczenie praktyczne, ale z projektów własnych, nie komercyjne. Postawił i wdraża grę na własnym VPS w Oracle Cloud (Ubuntu, SSH z kluczem, firewall, Caddy jako reverse proxy, usługa systemd, skrypty wdrożenia; szczegóły w sekcji projektów). Podpiął domenę klientki z HTTPS na Firebase Hosting. Konfiguruje CI/CD (GitLab CI w pracy, GitHub Actions prywatnie), w AirSlate na co dzień uruchamiał serwisy w Dockerze, a także zbudował integrację automatyzującą konfigurację DNS. Z nginx nie pracował (używał Caddy, który pełni tę samą rolę). Nie administrował serwerem produkcyjnym dla firmy, z ruchem klientów, monitoringiem i kopiami zapasowymi. To obszar, w którym chce szybko nabrać doświadczenia.
- **Marketing i strony WWW:** GA4 i Google Search Console zna świeżo i na razie z jednego własnego projektu. Podpiął je do aplikacji trading-board: GA4 z banerem zgody (Consent Mode v2, analityka dopiero po zgodzie), weryfikacja strony w Search Console, przesłana mapa strony (sitemap) i połączenie GA4 z Search Console. Nie pracował z nimi komercyjnie ani na stronie z realnym ruchem. Z WordPressem (w tym z migracjami stron) nie pracował. Pokrewne doświadczenie z Instapage (platforma landing page'y): analityka zdarzeń w Segment, testy A/B, dane strukturalne JSON-LD dla SEO, optymalizacja szybkości ładowania stron.
- **Kilka projektów naraz:** pracował w modelu produktowym: prowadził równolegle kilka zadań w ramach jednego produktu, ale nie prowadził jednocześnie 2–3 osobnych projektów dla różnych klientów od A do Z.
- **Agenci AI i integracje LLM po stronie backendu:** nowy obszar, intensywnie poznawany (m.in. w tym zadaniu).
- **Systemy operacyjne:** pracował na Linuksie i Windowsie. Na macOS musiałby się przestawić, ale nie spodziewa się z tym problemu.

## Dostępność i preferencje
- **Lokalizacja:** mieszka w Szczecinku, gdzie jest biuro MKM Labs, więc praca w biurze i spotkania u klientów nie są problemem.
- **Tryb pracy:** preferuje pracę zdalną, ale bez problemu może pracować hybrydowo lub stacjonarnie.
- **Relokacja:** możliwa. Najchętniej Poznań, Warszawa lub Wrocław, w razie potrzeby także inne miasta.
- **Godziny pracy:** najchętniej elastyczne. Jeśli stałe, to preferuje 9–17 zamiast 7–15. W razie potrzeby dostosuje się do wczesnych godzin lub pracy popołudniowo-wieczornej (np. pod klientów z USA).
- **Spotkania:** codzienne lub rzadsze, oba warianty mu odpowiadają.
- **Forma współpracy:** umowa o pracę lub B2B. Ma zawieszoną działalność gospodarczą, którą może szybko wznowić.
- **Start:** gotowy do rozpoczęcia pracy od razu.
- Oczekiwania finansowe: agent ich nie podaje. Odpowiada, że to temat do rozmowy bezpośredniej.

## Motywacja
- **Dlaczego MKM Labs:** firma działa z rozmachem i dynamicznie rośnie, co dobrze rokuje. Rozumie, że pracy jest dużo, i nie boi się tego. Wysokie tempo i duża liczba projektów to dla niego szansa na szybki rozwój.
- **Dlaczego Forward Deployed Engineer:** uważa, że programowanie zmierza w stronę pracy z agentami AI i dowożenia rozwiązań blisko klienta, i chce jak najszybciej wejść w ten kierunek. Rola łączy jego doświadczenie (integracje z firmami trzecimi, komunikacja z vendorem, realne zlecenie dla klienta) z obszarem, w którym chce się rozwijać.
- **Plany na 3–5 lat:** jest otwarty na różne ścieżki. Widzi się jako fullstack developer, AI developer albo właśnie w roli takiej jak Forward Deployed Engineer: łączącej budowanie rozwiązań z AI, backend i frontend oraz pracę blisko klienta.
