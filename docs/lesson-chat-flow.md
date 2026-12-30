# How lesson chat works

The chat on a lesson's Overview tab answers from that lesson's own text: a YouTube transcript or a PDF. This page follows one question from the keyboard to the saved reply. The design is in [lesson-overview-tab.md](lesson-overview-tab.md).

## 1. The parts

```mermaid
flowchart LR
    subgraph web["Web: the lesson page"]
        ui["LessonChat and ChatComposer"]
        store["Chat store<br/>(lives above the tabs)"]
        md["ChatMarkdown<br/>(reply to text and chips)"]
    end

    subgraph api["API (the Local Service in the Desktop App)"]
        routes["/topics/:topicId/chat<br/>(checks the Learner may open the lesson)"]
        svc["lessonChat.service"]
        source["lessonSource<br/>(the lesson's text)"]
        retrieval["lessonRetrieval<br/>(what to send)"]
        embedder["localEmbedder<br/>(runs on this machine)"]
    end

    db[("Database<br/>lesson source, vectors,<br/>lesson_chat_messages")]
    provider(["Learner's AI Provider"])

    ui --> store --> routes --> svc
    store --> md --> ui
    svc --> source --> db
    svc --> retrieval --> embedder
    retrieval --> db
    svc --> db
    svc <-->|"rewrite the question, then answer"| provider
```

## 2. One question, end to end

```mermaid
sequenceDiagram
    autonumber
    actor L as Learner
    participant W as Web chat
    participant A as API controller
    participant S as Chat service
    participant D as Database
    participant P as AI Provider

    Note over W,D: Opening the tab: GET /topics/:id/chat returns the saved messages,<br/>whether this lesson can be chatted about, and whether a Provider is set up

    L->>W: types a question and presses Enter
    W->>A: POST /topics/:id/chat/stream with message and position
    A->>S: start()
    S->>D: load the lesson text and the last 8 messages
    Note over A,S: An empty or too long question, or a lesson without text,<br/>fails here as an ordinary HTTP error
    A-->>W: connected

    opt lesson over 1,800 words
        S->>P: rewrite the question as search queries
        P-->>S: scope and queries
        S->>D: search the lesson's vectors (scope "part" only)
    end

    S->>P: prompt with excerpts, position, conversation and question
    loop each piece of the reply
        P-->>S: text
        S-->>W: server-sent event with the text
        W-->>L: the reply grows on screen
    end
    S->>D: save the question and the reply together
    S-->>W: completed
```

`position` is the seconds into the video, or the PDF page the Learner is on.

## 3. How the context is picked

This is the part that decides what the model gets to read.

```mermaid
flowchart TD
    start(["Question and position"]) --> load["Load the lesson text<br/>video: transcript segments<br/>PDF: pages cut into about 120 words"]
    load --> size{"Over 1,800 words?"}
    size -- "no" --> full["Send the whole lesson"]

    size -- "yes" --> understand["One Provider call:<br/>up to 3 standalone queries,<br/>and scope: part or whole"]
    understand -. "no usable reply" .-> fallback["Search for the question as typed<br/>and the one before it"]
    understand --> scope{"Scope?"}
    fallback --> scope

    scope -- "whole" --> spread["Excerpts spread evenly,<br/>up to 5,000 words"]

    scope -- "part" --> keyword["Keyword search (BM25)<br/>best 8 per query"]
    scope -- "part" --> meaning["Meaning search: embed the query here,<br/>compare with stored vectors<br/>best 8 per query"]
    keyword --> merge["Merge all the rankings<br/>(reciprocal rank fusion), keep 8"]
    meaning --> merge
    merge --> matched{"Anything matched?"}
    matched -- "yes" --> near["Add the part before and after each"]
    matched -- "no" --> overview["Take a spread of the lesson"]

    pinned["Taken first: times or pages named in the question,<br/>and where the Learner is now"] --> budget
    near --> budget["Fill up to 1,800 words,<br/>then put back in lesson order"]
    overview --> budget

    full --> prompt["Each line labelled [03:28] or [p. 4]<br/>so the reply can cite it"]
    spread --> prompt
    budget --> prompt
```

- The queries are the rewrites plus the question as typed, so a bad rewrite cannot lose what was asked.
- A page named in the question, and the PDF page the Learner is on, are taken whole, within the budget.
- Words are counted and matched with `Intl.Segmenter` in Chinese and Japanese, which put no space between them.
- If the embedding model cannot load, keywords alone are used.
- The vectors were made when the lesson's source was added. See [embedding-flow.md](embedding-flow.md).
- On the Website, meaning search finds the right PDF page but not the exact passage on it.

## 4. How a reply ends

```mermaid
stateDiagram-v2
    direction LR
    [*] --> Idle
    Idle --> Streaming: question sent
    Streaming --> Saved: reply completed
    Streaming --> Saved: Stop, or leaving the lesson, after some text
    Streaming --> Idle: Stop before any text
    Streaming --> Failed: error or lost connection
    Failed --> Streaming: Try again, or a new question
    Failed --> Idle: Clear
    Saved --> Streaming: next question
    Saved --> Idle: Clear
```

- A failed reply saves nothing, neither the question nor the part that arrived.
- A reply that stops at the model's output limit is saved with `truncated` set. The chat says it was cut off and offers **Continue** under the last reply, which asks the model to go on.
- Nothing is retried automatically, here or on the server, because the Provider may bill every request.
- With no Provider set up, the question box is replaced by **Connect provider**.
- With one saved, a chip at the left of the box picks the model. It saves through `PUT /ai/selection`, the same app-wide choice Settings makes, so the chat request itself names no model.
- Switching tabs does not stop a reply: the store sits above the tabs.

## 5. From reply text to clickable places

```mermaid
flowchart LR
    reply["Reply text"] --> parser["chatMarkdown parser<br/>(never produces HTML)"]
    parser --> time["[03:28] becomes a chip<br/>that moves the video there"]
    parser --> page["[p. 4] becomes a chip<br/>that scrolls the PDF there"]
    parser --> general["[general] labels the paragraph<br/>'General knowledge, not from this lesson'"]
```

## What goes to the Provider

The lesson title, the chosen excerpts, the position, up to 8 earlier messages and the question. The rewrite call sends the title, the first lines of the lesson, up to 6 earlier messages and the question. A lesson of 1,800 words or fewer costs one call per question, a longer one costs two.

## Where the code is

| Step | File |
| --- | --- |
| Screen | `apps/web/src/app/[locale]/topics/[topicId]/(topic)/components/chat/` |
| Chat state and streaming | `.../(topic)/utils/lessonChat.store.ts` |
| Choosing the model | `.../(topic)/utils/chatModel.store.ts`, `components/chat/ChatModelPicker.tsx` |
| Reply parsing | `.../(topic)/utils/chatMarkdown.utils.ts` |
| Routes and events | `apps/api/src/routes/chat/`, `apps/api/src/controllers/chat/` |
| Order of work, saving | `apps/api/src/services/chat/lessonChat.service.ts` |
| Lesson text | `apps/api/src/services/chat/lessonSource.ts` |
| Question rewrite | `apps/api/src/services/chat/lessonQuestion.ts` |
| Picking excerpts | `apps/api/src/services/chat/lessonRetrieval.ts` |
| Prompts | `apps/api/src/services/chat/lessonChat.prompt.ts` |
| Stored messages | `apps/api/src/repositories/chat/lessonChat.repo.ts` |
