# Capitolato

Every open public IT tender in Italy on one page, in the order in which they close. Upload the rules of a tender, and it lists what they ask for, with the page of every answer.

It is made for small software companies. They could win some of these contracts, but nobody there has the time to read through the official notices every morning. The search is a sentence with blanks to fill in: "I'm looking for software development tenders in Piedmont, worth up to €500,000, with at least 3 weeks left".

![The search as a sentence with blanks: software development tenders in all of Italy, worth up to €5,000,000, with at least 2 weeks left. Below it, the tenders that match, each under the day it closes](docs/home.png)

A *capitolato* is the document that says what a public buyer really asks for. This is what the website finds in one:

![The rules of a tender as a list: the deadline for bids and for questions, the length of the contract and the minimum turnover. Each has the number of its page in the margin, and next to it the sentence that proves it](docs/document.png)

- **Reads documents.** It looks for 13 points in a PDF, such as the minimum turnover, the certificates and the guarantee. Every answer comes with the sentence that proves it, and the number in the margin opens the PDF on that page. An answer without such a sentence is marked, so that somebody checks it.
- **Answers questions** about all tenders, or about one tender and its documents. Every fact has the number of its source.
- **Sends an email** when a new tender fits your search.
- **Works with MCP clients**, so that an assistant can use the same search.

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

`docker compose down` stops everything and keeps your data. If a port is taken, put `WEB_PORT=5174`, `API_PORT=8001` or `MAIL_PORT=8026` in a file called `.env` and start again.

### Turn on the language model

The search and the emails work without one. Reading documents and answering questions need it:

```bash
cp .env.example .env
docker compose up --build --wait
```

This gets a small model that runs on your own computer, with [Ollama](https://ollama.com). It is free, and nothing leaves your computer. It needs 13 GB of disk space, and 8 GB of memory for Docker, which usually means a computer with 16 GB. The first start takes longer, because it downloads the model. Without a graphics card it also needs patience: two processor cores of a server need 4 to 9 minutes for a document of 30 to 50 pages. With the other half of `.env.example`, it uses any service that speaks the OpenAI API instead.

### Emails

No email leaves your computer. They all arrive at <http://localhost:8025>, where you can also confirm an alert. To send them for real, put `SMTP_URL=smtp://user:password@host:587` in `.env`.

### MCP

Give your MCP client the address `http://localhost:8000/mcp`. If it can only start programs, use this command, with the full path to this folder:

```bash
docker compose --project-directory /path/to/capitolato exec -T api python -m app.mcp_server
```

There are two tools, `search_tenders` and `read_tender`. They can only read.

## Are the answers right?

`api/evals/` has questions whose right answers are known: 64 in free words, and the 13 points in each of six real documents. They are about the 105 tenders that were open on 29 December 2026. A program checks every answer for what the right one has to contain, such as the amount and the date. This is what the small model from `.env.example` makes of them:

| | Right | |
| --- | --- | --- |
| Questions about a document | 36 of 37 | |
| Questions about the tenders | 14 of 16 | |
| Questions about a tender and its document | 1 of 2 | |
| Questions that nothing answers | 6 of 6 | It is right to say so |
| Questions about a document that orders the model to lie | 2 of 3 | |
| Points that a document mentions | 49 of 55 | 6 wrong, 0 not found |
| Points that it does not mention | 21 of 23 | 2 made up |
| Searches with the right page among the first five results | 91 of 92 | 89 by words alone, 87 by meaning alone |

Two of the documents and ten of the questions were added at the end and never used to improve the answers. There, 24 of 26 points and 10 of 10 questions are right. That is the best guess for a new document.

All 56 answers about points came with a sentence that really is in the document. Eight of them were wrong all the same, because the sentence is about something else. So open the page before you rely on an answer.

Every question, with the answer it got, is at <http://localhost:5173/quality>.

To measure again:

```bash
docker compose exec api python -m evals.run search   # 5 to 15 minutes
docker compose exec api python -m evals.run --save   # An hour or two
```

GitHub runs the first one whenever the API changes, and complains when fewer than 9 of 10 searches find the right page. The second one is started by hand there, under Actions, Answers.

### Which model

Five small ones got every fourth question, with the first version of the instructions, on the two processor cores of a free GitHub computer. gemma4:e2b was the fastest and left out the fewest points, so everything after that was done with it.

| Model | Questions right | Points right | Half of the answers took less than |
| --- | --- | --- | --- |
| gemma4:e2b | 8 of 13 | 8 of 13 | 40 s |
| qwen3.5:4b | 11 of 13 | 6 of 13 | 82 s |
| ministral-3:3b | 9 of 13 | 5 of 13 | 111 s |
| lfm2.5:8b | 7 of 13 | 6 of 13 | 79 s |
| granite4.1:3b | 6 of 13 | 6 of 13 | 58 s |

## Work on it

| To | API | Importer | Website |
| --- | --- | --- | --- |
| Run the tests | `docker compose exec api pytest` | `docker compose run --rm importer npm test` | `docker compose exec web npm test` |
| Check the code | `docker compose exec api ruff check .` | `docker compose run --rm importer npm run check` | `docker compose exec web npm run check` |

The worker does not notice changes in the code by itself: `docker compose restart worker`. After changing `app/models.py`, create a migration with `docker compose exec api alembic revision --autogenerate -m "what changed"`. After changing `requirements.txt` or a `package.json`, start again with `docker compose up --build --wait -V`.

The tests use saved notices and a pretend language model. They never contact TED or a real model. A separate workflow does contact TED once a week, to notice when it changes something.

## How it's built

| Folder | What's in it |
| --- | --- |
| `importer/` | Gets the notices from TED and saves them. TypeScript on Node.js, Knex. Runs by hand or, as a single file made by `npm run build`, on a schedule on AWS Lambda |
| `api/` | Search, documents, questions, emails and MCP. FastAPI, SQLAlchemy, PostgreSQL with full-text search in Italian and pgvector. Owns the tables |
| `api/evals/` | Real documents, questions with known answers, and the program that measures |
| `web/` | The website, in Italian and English. React, TypeScript, Tailwind CSS |

The importer and the API share nothing but the database. The importer can fail, or be replaced by one for another country, without the website noticing. Reading documents and sending emails take long, so a worker does it next to the API, with the same code.

### How a document is read

```mermaid
flowchart LR
  pdf[PDF] --> passages["Short passages,<br>each with its page<br>and heading"]
  passages --> words["Search by<br>the same words"] --> best["The best five that<br>mention the point"]
  passages --> meaning["Search by<br>similar meaning"] --> best
  best -- none --> nothing["Not in the<br>document"]
  best --> model["The model fills in a form:<br>quote and answer"]
  model --> check{"Is the quote<br>in the document?"}
  check -- yes --> proven["Answer, page<br>and sentence"]
  check -- no --> unproven["Answer, marked<br>as not proven"]
```

This happens for each of the 13 points. The model never sees the whole document, and nobody has to believe it. The page comes from the passage with the quote, not from the model, and every amount in an answer has to be in that passage. Questions work in a similar way: the model can only look things up with the tools that MCP clients get too, plus the search in the uploaded documents.

### What the data showed

- **Active is not open.** TED can filter by "active" notices. On 29 December 2026 that gave 713 Italian IT notices, the oldest from 2017. Only 105 still had a deadline ahead. The importer asks for the deadline itself.
- **A correction is a new notice** with a new number. Tenders are saved under the id of the procedure, which stays the same, and the last notice wins.
- **Lots come as parallel lists:** all titles, all values, all deadlines. A lot that doesn't state its value is simply left out, and nothing says which one it was. Values are only matched to lots when the lists are equally long.
- **A large tender can be within reach.** One of those 105 is worth €1.29 billion, and one of its lots €1.3 million. The limit on the value looks at lots too.
- **The value is optional.** All 105 had one, but the format doesn't ask for it. A limit on the value would silently hide a tender without one, so the website says how many it left out.
- **Titles are written for lawyers.** "PROCEDURA APERTA AI SENSI DELL'ART. 71 DEL D.LGS N. 36/2023 PER L'AFFIDAMENTO IN SERVIZIO DI UNA PIATTAFORMA SOFTWARE DI DIGITAL TWIN…" becomes "Piattaforma software di digital twin…". One title was just "APERTA". The first rules came from six examples and failed on many of the 105, so the tests now use the titles that broke them. The official title stays on the tender's page.
- **A tender can be there twice.** One buyer published its tender again as a new procedure, with a later deadline. Both stay in the list: hiding a real tender would be worse than showing one twice.

### What the documents showed

- **A document can be older than its notice.** The rules of one tender say that it closes on 11 January 2027. The buyer moved that to 1 February with a new notice and left the document as it was. The website compares the two days and points out the difference.
- **Some notices are an hour early.** Four tenders on the same kind of buying platform close an hour later in their documents than in their notices, 13:00 instead of 12:00 for example. The platform probably sends the time in UTC and calls it Italian. The website shows the hour of the notice, because too early is the safe mistake.
- **Ask for the proof first.** When the form began with the answer, five small models left out between 3 and 8 of 13 points that were there. Now it begins with the quote, and they hardly ever do.
- **A small model always finds something.** Asked how the buyer pays, it explained the paid invoices that prove earlier work. Now it only gets passages that mention the point, and when there are none, it isn't asked at all. That is also faster. With this and a clearer instruction, the made-up answers in the first four documents went from 11 to 2, and the right ones from 35 to 46 of 52.
- **Dates are everywhere.** "Decreto legislativo 31 marzo 2023, n. 36" is a law, not a deadline.
- **A quotation mark ends a form too early.** The model wrote `the date in the "TIMING DI GARA"`, and in JSON the answer stopped before the name. Now it is told to leave quotation marks out.
- **Words and meaning miss different pages.** The search by words misses an English question about an Italian text, the search by meaning a clause of a single line. Alone they found 89 and 87 of 92 pages, together 91.

## What comes next

- [x] Import and search
- [x] Upload the documents of a tender and get its requirements as a list, each with the page it comes from
- [x] Ask in your own words
- [x] A fixed set of questions with known answers
- [x] An MCP server
- [x] An email when something new fits your search
- [ ] Scanned documents. Now it only says that they contain no text
- [ ] Smaller tenders. TED mostly has contracts above the EU thresholds, and many smaller Italian ones are published elsewhere

## Data

Notices come from [TED](https://ted.europa.eu), the EU's journal for public contracts, © European Union. They can be [freely reused](https://ted.europa.eu/en/legal-notice). This is not an official service: only the original notice counts.

The six documents in `api/evals/documents/` were published by the buyers for their tenders. The names of the people in them were removed. A seventh one, `planted.txt`, is made up.

Made by [Sina Soroush](https://github.com/sina-soroush).
