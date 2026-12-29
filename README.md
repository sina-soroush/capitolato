# Capitolato

Every open public IT tender in Italy on one page, in the order in which they close.

It is made for small software companies. They could win some of these contracts, but nobody there has the time to read through the official notices every morning. The search is a sentence with blanks to fill in: "I'm looking for software development tenders in Piedmont, worth up to €500,000, with at least 3 weeks left".

![The search as a sentence with blanks: software development tenders in all of Italy, worth up to €5,000,000, with at least 2 weeks left. Below it, the tenders that match, each under the day it closes](docs/home.png)

A *capitolato* is the document that says what a public buyer really asks for. Reading it for you is the next step.

**In progress.** Importing and searching tenders works. See [what comes next](#what-comes-next).

## Run it on your computer

You need [Docker](https://www.docker.com/products/docker-desktop/).

1. Start everything. The first time takes a few minutes.

   ```bash
   docker compose up --build --wait
   ```

2. Import the tenders that are open today. You can run this again at any time.

   ```bash
   docker compose run --rm importer
   ```

3. Open <http://localhost:5173>. The API describes itself at <http://localhost:8000/docs>.

`docker compose down` stops everything and keeps your data. If a port is taken, put `WEB_PORT=5174` or `API_PORT=8001` in a file called `.env` and start again.

## Work on it

| To | API | Importer | Website |
| --- | --- | --- | --- |
| Run the tests | `docker compose exec api pytest` | `docker compose run --rm importer npm test` | `docker compose exec web npm test` |
| Check the code | `docker compose exec api ruff check .` | `docker compose run --rm importer npm run check` | `docker compose exec web npm run check` |

After changing `app/models.py`, create a migration with `docker compose exec api alembic revision --autogenerate -m "what changed"`. After changing `requirements.txt` or a `package.json`, start again with `docker compose up --build --wait -V`.

The tests use saved notices and never contact TED. A separate workflow does that once a week, to notice when TED changes something.

## How it's built

| Folder | What's in it |
| --- | --- |
| `importer/` | Gets the notices from TED and saves them. TypeScript on Node.js, Knex. Runs by hand or, as a single file made by `npm run build`, on a schedule on AWS Lambda |
| `api/` | Search and details. FastAPI, SQLAlchemy, PostgreSQL full-text search in Italian. Owns the tables |
| `web/` | The website, in Italian and English. React, TypeScript, Tailwind CSS |

The importer and the API share nothing but the database. The importer can fail, or be replaced by one for another country, without the website noticing.

### What the data showed

- **Active is not open.** TED can filter by "active" notices. On 29 December 2026 that gave 713 Italian IT notices, the oldest from 2017. Only 105 still had a deadline ahead. The importer asks for the deadline itself.
- **A correction is a new notice** with a new number. Tenders are saved under the id of the procedure, which stays the same, and the last notice wins.
- **Lots come as parallel lists:** all titles, all values, all deadlines. A lot that doesn't state its value is simply left out, and nothing says which one it was. Values are only matched to lots when the lists are equally long.
- **A large tender can be within reach.** One of those 105 is worth €1.29 billion, and one of its lots €1.3 million. The limit on the value looks at lots too.
- **The value is optional.** All 105 had one, but the format doesn't ask for it. A limit on the value would silently hide a tender without one, so the website says how many it left out.
- **Titles are written for lawyers.** "PROCEDURA APERTA AI SENSI DELL'ART. 71 DEL D.LGS N. 36/2023 PER L'AFFIDAMENTO IN SERVIZIO DI UNA PIATTAFORMA SOFTWARE DI DIGITAL TWIN…" becomes "Piattaforma software di digital twin…". One title was just "APERTA". The first rules came from six examples and failed on many of the 105, so the tests now use the titles that broke them. The official title stays on the tender's page.
- **A tender can be there twice.** One buyer published its tender again as a new procedure, with a later deadline. Both stay in the list: hiding a real tender would be worse than showing one twice.

## What comes next

- [x] Import and search
- [ ] Upload the documents of a tender and get its requirements as a list, each with the page it comes from
- [ ] Ask in your own words: "which of these need ISO 27001?"
- [ ] A fixed set of questions with known answers, run on every change, to see whether the answers get better or worse
- [ ] An MCP server, so that an assistant can use the same search
- [ ] An email when something new fits your search

TED mostly has contracts above the EU thresholds. Many smaller Italian tenders are published elsewhere and are not covered yet.

## Data

Notices come from [TED](https://ted.europa.eu), the EU's journal for public contracts, © European Union. They can be [freely reused](https://ted.europa.eu/en/legal-notice). This is not an official service: only the original notice counts.

Made by [Sina Soroush](https://github.com/sina-soroush).
