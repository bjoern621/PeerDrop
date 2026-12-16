# Getting Started Development

Dieses Dokument beschreibt, wie eine lokale Entwicklungsumgebung für PeerDrop eingerichtet wird.

## Voraussetzungen

Stelle sicher, dass die folgenden Programme auf deinem System installiert sind:

-   **Node.js:** Für das Frontend. ([Download Node.js](https://nodejs.org/) oder `winget install OpenJS.NodeJS`)
-   **.NET SDK Version 9.0:** Für das Backend. ([Download .NET SDK](https://dotnet.microsoft.com/download) oder `winget install Microsoft.DotNet.SDK.9`)
-   **Docker und Docker Compose:** Für die Containerisierung und die einfache Einrichtung der gesamten Umgebung. ([Download Docker](https://www.docker.com/products/docker-desktop/))
-   **Git:** Zur Versionskontrolle. ([Download Git](https://git-scm.com/downloads))
-   **(Empfehlung) VSCode** Für die Frontendentwicklung. (`winget install Microsoft.VisualStudioCode`)
-   **(Empfehlung) JetBrains Rider** Für die Backendentwicklung. (`winget install JetBrains.Rider`)

## Setup

Klone das Repository, falls noch nicht geschehen:

```bash
git clone https://github.com/bjoern621/PeerDrop.git
```

### 1. Review-Umgebung

Die Review- (Stage-) Umgebung basiert auf einer einzigen Docker Compose Datei. Um den Branch schnell zu testen kann Docker Compose Up direkt in VSCode genutzt werden:

#### Docker Compose in VSCode:

![alt text](image-2.png)

In der Review-Umgebung sind folgende Schnittstellen verfügbar:

-   Frontend: [`http://localhost:80`](http://localhost:80)
-   Backend: [`http://localhost:8080`](http://localhost:8080)
-   Postgres Datenbank: `localhost:5432`

### 2. Entwicklung-Umgebung

Während der aktiven Entwicklung sollte nicht mit der Docker Compose Datei gearbeitet werden, da diese z.B. kein [Hot Reload](https://www.it-intouch.de/glossar/hot-reload/) unterstützt. Die Umgebung für die Entwicklung kann wie folgt eingerichtet werden.

_Frontend_

1. Führe `npm install` in `<base_dir>/frontend/` aus.
2. Starte das Frontend z.B. **F5**-Taste in VSCode.
3. Frontend ist unter [`http://localhost:5173`](http://localhost:5173) verfügbar.

---

_Backend_

1. Öffne das Backend in JetBrains Rider. (**Öffne die .sln-Datei unter `<base_dir>/backend/backend.sln` nicht das gesamte Projekt!**)
2. Starte das Backend über die Konfiguration oben rechts:

![alt text](image-3.png)

3. Das Backend ist verfügbar unter [`http://localhost:5023`](http://localhost:5023).

Lokal bleiben `TURN_HOST` und `TURN_SECRET` ungesetzt.
Das Backend schickt dann keine ICE-Server an die Peers.
Zwei Tabs auf einem Rechner verbinden sich trotzdem über ihre Host-Kandidaten.
In Produktion nennt `TURN_HOST` den coturn-Host.
`TURN_SECRET` trägt dort das `static-auth-secret` von coturn, mit dem das Backend kurzlebige TURN-Zugangsdaten signiert.

---

_Datenbank_

1. Nutze "Compose Up - Select Services" ([siehe dieses Bild](#docker-compose-in-vscode:)) in VSCode und wähle nur die Datenbank aus.
2. Die lokale Entwicklungsdatenbank ist unter `localhost:5432` verfügbar.

Beim Erstellen der Datenbank wird das aktuelle Schema aus `<base_dir>/database/database_ddl/` geladen. Das Schema kann manuell geändert werden, besser ist aber ein Mapping in Rider zu erstellen. So kann das Datenbank Schema leichter aktualisiert werden:

1. In Rider öffne **View** > **Tool Windows** > **Database**.
2. Klicke **Connect to database...**.
3. Wähle **Add data source manually** und **Next**.
4. Suche **PostgreSQL** als **Data source** aus und wähle **Next**.
5. User: **postgres** und Password: **passwort**, dann **Connect to Database**.
6. Im Database Menü auf **New** (+) und **DDL Data Source**.
7. **Add directories or DDL files**, wähle den Ordner `<base_dir>/database/database_ddl/`, dann **OK**.
8. Wähle **Properties** (DB Symbol, rechts neben +) > **DDL Mappings**.
9. Füge ein neues Mapping zwischen **postgres@localhost** und **DDL data source** hinzu.
10. Wähle unter **Scope** **peerdrop** > **public** aus. (Drücke **Refresh** (Kreis Symbol), wenn **public** nicht angezeigt wird.)
11. Drücke **OK**. Wähle **Later**.
12. Rechtsklick auf **postgres@localhost** > **DDL Mapping** > **Apply from ...** > **Execute**. <= **Dieser Schritt aktualisiert das lokale Datenbankschema mit dem aktuellen Schema des Projekts**.
13. Wähle **Properties** > **postgres@localhost** > **Schemas**.
14. Entferne alle Haken und setze den Haken bei **peerdrop** > **public**. Wähle **OK** und **Yes**.

Jetzt ist die Entwicklungsumgebung komplett eingerichtet.

## End-to-End-Tests

Die Playwright-Tests unter `frontend/e2e/` spielen die Abläufe des Dashboards mit zwei Peers durch, je ein eigener Browser-Kontext mit eigenem Token.
Sie laufen gegen den Stack aus Docker Compose, den `task up` baut und startet.
`PEERDROP_URL` richtet sie auf eine andere Adresse.

```bash
task up
task e2e
task e2e -- --project=chromium e2e/blocking.spec.ts
```

Jeder Test läuft in Chromium und Firefox.
Die Oberfläche läuft dabei auf Englisch, und die Suche nach Geräten im Netzwerk bleibt aus, da sonst jeder Peer alle anderen Test-Peers desselben Rechners sähe.
Ein Fehlschlag hinterlässt einen Trace unter `frontend/test-results/`, den `npx playwright show-trace` öffnet.

Unter NixOS liefert `nix develop` die Browser passend zur Version von `@playwright/test`.
Wer die Version in `frontend/package.json` hebt, hebt sie im `flake.lock` mit.
Auf anderen Systemen lädt `npx playwright install` die Browser.

Der Server sperrt eine IP-Adresse nach wenigen Anfragen an unbekannte Tokens, für alle Tests auf diesem Rechner.
Ein Test fragt darum nie einen Token ab, der offline ist.

## Senden aus dem Terminal

`task send` schickt Dateien und Ordner an einen Token, über die PeerDrop-Seite in einem Chromium ohne Fenster.
Das Skript fährt die Seite mit derselben Klasse `Peer` aus `frontend/e2e/peers.ts` wie die End-to-End-Tests.

```bash
nix develop --command go-task -x send -- --to abcde notes.txt fotos/
```

Der Empfänger muss das Angebot auf seinem Gerät mit ACCEPT annehmen.
Ein Ordner kommt mit seinen versteckten Dateien an.
Leere Unterordner bleiben weg.
Ohne `PEERDROP_URL` sendet das Skript über https://peerdrop.de.
`-x` reicht den Exit-Code des Skripts durch, den der Kopf von `frontend/scripts/send.ts` erklärt.

Der Server sperrt die IP-Adresse nach wenigen Anfragen an unbekannte Tokens, auch für den Browser auf demselben Rechner.
Ein Token, den das Skript als offline meldet, sollte darum vor dem nächsten Versuch geprüft werden.

## Übersetzungen

Die Oberfläche übersetzt ihre Texte mit [i18next](https://www.i18next.com/) und [react-i18next](https://react.i18next.com/).
Jeder Text auf dem Bildschirm steht in einer Sprachdatei unter `frontend/src/i18n/locales/<sprache>/`, je eine Datei pro Bereich wie `common`, `landing` oder `dashboard`.
Komponenten holen ihre Texte mit `useTranslation()`.
Code außerhalb von React ruft `i18n.t()` aus `frontend/src/i18n/i18n.ts` auf.
Die deutschen Dateien legen die Schlüssel fest: `frontend/src/i18n/resources.ts` lässt den Typecheck scheitern, sobald einer anderen Sprache ein Schlüssel fehlt.

Eine neue Sprache kommt so hinzu:

1. Kopiere `locales/de/` nach `locales/<code>/` und übersetze die Texte.
2. Trage die Sprache in `LANGUAGES` in `frontend/src/i18n/languages.ts` ein, mit ihrem Namen in der eigenen Sprache.
3. Binde ihre Dateien in `frontend/src/i18n/resources.ts` ein.
4. Ordne ihr in `frontend/src/components/LanguageToggle/LanguageToggle.tsx` eine Flagge aus `country-flag-icons` zu.
