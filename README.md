# Cipher

**Turn documents into something you can use.**

Cipher is a desktop app that reads your documents with AI and gives them back in a more useful form: explained in plain words, as flashcards, as a quiz, as a list of facts, or simply as clean text. Download the result as Word, PDF, Markdown, Anki cards or a spreadsheet.

It takes PDFs, Word files, slides, spreadsheets, e-books, web pages and photos of pages, one at a time or a whole folder in one go. It's made for anyone who has to get something out of documents: students, researchers, and people who read reports, contracts and manuals for work.

> **Status: work in progress.** Cipher is a local app for now. A website is planned (see [Roadmap](#roadmap)).

---

## What it can make

| Result | What you get |
|--------|--------------|
| **Simple summary** | The document in everyday words: a one-line version, a short explanation, a comparison, key points, common mix-ups and the words to know |
| **Flashcards** | Cards you can turn over and sort into "knew it" and "again" in the app, or open in Anki |
| **Quiz** | Multiple choice and true-or-false questions with explanations, to take in the app or to print with the answers at the end |
| **In-depth explanation** | The subject at university level, in sections, with key terms, main results, debates and the most relevant references. A research paper also gets its question, method, sample, findings and limitations |
| **Key facts** | Facts with the sentences that state them, terms, people, places and names, and the questions the document leaves open |
| **Numbers** | The figures that matter, how they changed and what they mean, with charts. When the document gives an earlier and a later number, Cipher works out the change itself and marks it as calculated. For reports and surveys; documents without data are turned down |
| **Clean text** | Just the text, tidied up, with its headings, lists and tables. Free, except for scans and images |

**Checked against the document.** Every flashcard and quiz question must come with a sentence that really is in the document, and may not contain a number the document lacks, or it is left out. Quotes in Key facts and In-depth explanation are checked word for word, and statements with numbers that aren't in the document are removed there and in Numbers. The result says how many were left out. Everywhere else, a number the document doesn't contain is pointed out so you can check it; that includes the Simple summary.

### Downloads

| Format | For |
|--------|-----|
| **Word, PDF** | Every kind of result. A quiz has its answers on a separate last page; flashcards can be cut out and folded |
| **Markdown** | Obsidian, Notion and other note apps |
| **Plain text** | Everything except flashcards and quizzes |
| **Anki** | Flashcards and quizzes, as a text file to open in Anki with File, Import |
| **Spreadsheet (CSV)** | Flashcards and quizzes, for Excel, Google Sheets or Quizlet |
| **JSON** | Developers. Not for clean text |

---

## The app

- **New**: add files, folders or links, choose what to make, and see the expected cost before you start. Jobs expected to cost $1 or more ask first.
- **Library**: every finished result, saved on this computer. Reopen, search, rename, download or delete it; deleted results stay in Cipher's trash for 30 days.
- **Settings**: what new jobs start with, the model in use, where your library is stored and what Claude has charged so far.

---

## Inputs

| Input | How Cipher reads it |
|-------|---------------------|
| **PDF** | The text is extracted locally, for free, with its paragraphs and headings kept apart. Menus and footers of saved Wikipedia pages are left out. Scanned PDFs (pages that are only pictures) are read by Claude instead, ten pages at a time. |
| **Word** (`.docx`) | Text extracted locally |
| **PowerPoint** (`.pptx`) | Slide text and speaker notes, in presentation order |
| **Excel** (`.xlsx`) | Every sheet as a table (up to 5,000 rows per workbook) |
| **EPUB** e-books | Chapters in reading order |
| **Text, Markdown, CSV** | Read as they are |
| **HTML files and web links** | Only the page's main content, without menus, footers and scripts. On Wikipedia and other wikis, language lists, categories and boxes with related articles are left out too. Paste any `http://` or `https://` link; links to PDFs and images work too. |
| **Images** (`.png`, `.jpg`, `.webp`, `.gif`, up to 3.75 MB) | Read by Claude: text is transcribed, tables become Markdown tables, and charts and figures are described with their numbers |

Everything except scanned PDFs and images is read on your computer at no cost. Reading with Claude costs roughly $0.001 per page or image.

For PDFs where the figures matter, turn on **Read images, charts and tables in PDFs**: every page is then sent to Claude, which transcribes the text and describes each chart, figure and table. It is off by default.

### Many files at once

Drop several files or a whole folder (subfolders included, up to 500 files per folder), and add links. Cipher works through them one by one:

- Each document gets its own result. Download one of them, or all of them together in a ZIP.
- A file that can't be read is listed with the reason, and the rest carry on. Only a problem that would stop every file — a rejected API key, no credit left, no internet — ends the batch early.
- **Stop** ends a run early and keeps the finished files, and the finished parts of a long document. The same goes for closing Cipher during a job, running out of credit or losing the connection. The result says what is missing. Scans that are still being read are only kept for clean text.

Long documents are read in full: they're split into parts and the results merged. If a part can't be read, the rest is kept and the result says what's missing. A part that Claude's safety filter refuses is read once more in smaller pieces, so only the refused piece is missing.

Lists of references are left out of what Claude reads, because they cost a lot and say little about the subject. In-depth explanation still gets them, and Clean text keeps them.

---

## Datasets for training AI (on hold)

Cipher can also turn documents into datasets for fine-tuning a language model. **This is switched off for new jobs**, because Anthropic's [Usage Policy](https://www.anthropic.com/legal/aup) doesn't allow training AI models on Claude's output without its permission. Datasets made earlier still open, and can be edited, combined and exported. To switch it back on, set `TRAINING_DATA` to `true` in `src/lib/format.ts`. What follows describes how it works.

### AI training data

This mode turns an entire document into a fine-tuning dataset. Cipher first looks at the document's beginning, middle and end for its title, language, a short summary and what kind of content it is. It then splits the text into chunks of about 2,000 tokens and asks Claude for grounded instruction–response pairs for each chunk, written in the document's own language. A progress bar shows how far along it is.

#### A recipe for every kind of content

A manual, a contract and a price list should not be turned into the same kind of questions. Cipher has seven recipes, each with its own types of questions, rules for answers and kind of flawed answer:

| Content | What the pairs teach |
|---------|----------------------|
| **Articles and textbooks** | Facts, explanations, comparisons and causes |
| **Guides and manuals** | Complete steps in order, fixes for problems, requirements and warnings |
| **Rules and contracts** | What a rule says, how it applies to a situation, and its exceptions |
| **FAQs and conversations** | Helpful replies to questions asked the way people really ask them, without personal details |
| **Stories and biographies** | What happens, who the people are, and why they act as they do |
| **Tables and statistics** | Exact values, comparisons and rankings, without any calculating |
| **Code and technical docs** | Using functions and APIs, with examples, parameters and errors |

By default Cipher chooses for you: Claude decides what the document is, and passages that are clearly a table or code get their own recipe. You can also pick one for the whole job. Every pair is labelled with its `kind` and `type`, and when a dataset mixes kinds, the ZIP also has one file per kind so you can train on one skill at a time.

Cipher asks for up to six pairs per chunk, and somewhat fewer for short ones. Parts that are only a list of references are skipped. **Make more questions** (optional, about 70% more cost) raises that to twelve.

Every pair is checked before it is kept:

- **Quote check** (free) — Claude must copy, word for word, the sentence or sentences each answer is based on. Cipher looks for that quote in the chunk and drops the pair if it isn't there, which catches made-up answers.
- **Number check** (free) — an answer with a number that is in neither its chunk nor its question is dropped. Whole numbers up to 20 are let through, because they are often written as words. Conversations get the same check.
- **Wording check** (free) — an answer that talks about "the passage" is dropped, because nobody who reads the dataset can see it.
- **Double-check** (optional, about 60% more cost) — a second Claude call reviews every pair against its chunk and removes answers with unsupported claims, questions that don't make sense on their own, and weak pairs (a score below 3 out of 5). It also removes conversations the chunk doesn't support, reworded questions the answer doesn't fit, and "flawed" answers that are actually right.
  If the double-check fails, Cipher tries once more, then says which part to read yourself and why.
- **Duplicates** within the document are removed.
- **You** can then go through the pairs in the app. Pairs edited or checked by a person are marked as such in `pairs.jsonl` and the dataset card.

**Extra formats** (optional, about 90% more cost) adds two reworded versions of every question, a plausible but flawed answer to each one for preference training, and a short multi-turn conversation per chunk. Both options are on by default.

```
document_ai-data.zip
├── pairs.jsonl          # master record: question, answer, quote, reworded questions, flawed answer, source, chunk
├── alpaca.jsonl         # {"instruction", "input", "output", "source", "chunk", "pair_id", "variant", "kind", "type"}
├── chat.jsonl           # {"messages": [user, assistant]}, the chat format most fine-tuning tools use
├── preferences.jsonl    # {"prompt", "chosen", "rejected"}, for preference training (DPO)   (extra formats)
├── conversations.jsonl  # {"messages": [...]}, multi-turn conversations                    (extra formats)
├── by-kind/             # the chat rows per kind of content, when there are several
├── chunks.jsonl         # the text chunks with "context" and "search_text", for retrieval (RAG)
├── stats.json           # source, title, language, model, options, counts, and what was removed and why
└── README.md            # Hugging Face dataset card
```

- Reworded questions become extra rows in `alpaca.jsonl` and `chat.jsonl`, all with the same answer. In `alpaca.jsonl`, `pair_id` links them to the original pair and `variant` is 0 for the original wording.
- Each chunk's `context` is a sentence or two placing it within the whole document, and `search_text` is that context followed by the chunk, ready to embed or index. Search finds chunks more reliably this way than from the chunk text alone (a technique known as contextual retrieval).
- `README.md` is a [Hugging Face dataset card](https://huggingface.co/docs/hub/datasets-cards): upload the folder to the Hub and each format appears as its own configuration, along with a description, the sources and how the data was made.

Token counts are estimates (about 4 characters per token). If some chunks fail — for example because of a rate limit — Cipher keeps the pairs it did generate, lists the skipped chunks in `stats.json` and says so on screen.

**Cost:** with Claude Haiku 5.5 and both options on, each chunk costs about $0.004, so a 50-page document comes to roughly $0.07 (about $0.03 with both options off). These are estimates, based on real runs with short documents.

### Combining datasets

Select two or more datasets on the **Datasets** screen and press **Combine**. ZIPs exported earlier can be imported there first. Cipher:

- removes duplicate pairs, ignoring differences in case, punctuation and spacing
- sets aside about 10% of the pairs for validation, chosen by a hash of each question, so a pair stays in the same split as the dataset grows; the reworded versions of a question always land in the same split as the original, so nothing leaks from training into validation
- keeps your corrections: an edited or checked pair wins over an older copy, and pairs you deleted don't come back
- keeps every pair's source file and chunk, and counts pairs per source
- writes a dataset card listing the sources, languages and models, and whether every pair was double-checked

```
combined_dataset.zip
├── pairs.jsonl                  # every pair, master record
├── alpaca/train.jsonl           alpaca/validation.jsonl
├── chat/train.jsonl             chat/validation.jsonl
├── preferences/train.jsonl      preferences/validation.jsonl     # when the sources have them
├── conversations/train.jsonl    conversations/validation.jsonl   # when the sources have them
├── by-kind/<kind>/train.jsonl   by-kind/<kind>/validation.jsonl  # when there are several kinds
├── chunks.jsonl                 # all chunks, deduplicated
├── stats.json                   # sources, languages, models, duplicates removed, split sizes, skipped files
└── README.md                    # Hugging Face dataset card with train and validation splits
```

A combined ZIP can itself be combined again, so you can keep adding documents to the same dataset, and ZIPs made by earlier versions of Cipher still work. Processing several documents with AI training data produces this same layout directly.

---

## Tech stack

- **Electron** — runs locally as a native desktop app, no browser required
- **React + TypeScript** — frontend UI
- **Claude Haiku 5.5 (Anthropic)** — understanding documents, and reading scanned pages and images
- **pdf-parse, pdf-lib, mammoth, html-to-text, JSZip** — reading files locally and writing Word files and ZIPs

---

## Getting started

> Requires [Node.js](https://nodejs.org/) and an [Anthropic API key](https://platform.claude.com/) with some prepaid credit. Clean text works without a key.

```bash
# 1. Clone the repo
git clone https://github.com/SedatAliMengi/cipher.git
cd cipher

# 2. Install dependencies
npm install

# 3. Add your Anthropic API key
#    Create a .env file in the project root:
echo "CLAUDE_API_KEY=your_key_here" > .env

# 4. Run the app
npm run dev
```

Your API key lives only in `.env`, which is excluded from version control via `.gitignore`. Never commit your key.

Cipher uses Claude Haiku 5.5 (`claude-haiku-5-5`): $0.10 per million input tokens and $0.50 per million output tokens for requests of up to 100,000 tokens, which works out to less than a cent for most documents. To use a different model, add a line like `CLAUDE_MODEL=claude-sonnet-5` to `.env`.

API usage is paid from prepaid credit. To cap what you can spend, set a monthly spend limit in the [Claude Console](https://platform.claude.com/settings/billing) under Settings → Billing.

---

## Roadmap

Cipher is being built local-first, then expanded outward.

- [x] Reading PDF, Word, PowerPoint, Excel, EPUB, text, HTML, web links, images and scans
- [x] Summaries, explanations, key facts and numbers, with quotes and numbers checked against the document
- [x] Many documents or whole folders at once
- [x] Library, cost estimates and a redesigned interface
- [x] Flashcards and quizzes
- [x] Downloads as Word, PDF, Markdown, Anki and CSV
- [x] Free conversion to clean text
- [x] Datasets for training AI (on hold, see above)
- [ ] Results in another language than the document's
- [ ] **Cipher on the web**, with accounts

---

## License

Cipher is source-available under the **PolyForm Noncommercial License 1.0.0**.
You're free to read, learn from, and use the code for personal and other
noncommercial purposes. **Commercial use, including selling Cipher or any
version of it, is not allowed without my permission.**

For commercial licensing, contact me through GitHub.

Copyright (c) 2026 Sedat Ali Mengi
