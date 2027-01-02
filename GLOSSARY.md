# Dozu

Dozu is a personal learning app. It ships as an open-source desktop app for one learner; the website is kept as a development build.

## Products

**Desktop App**:
The open-source local application a learner installs and uses on their own machine. It is the product that ships.
_Avoid_: client, desktop version, local edition

**Website**:
The browser build of Dozu, kept for development only and not shipped to production.
_Avoid_: web version, production site

**Local Service**:
The backend that runs on the learner's machine alongside the Desktop App and holds its business logic.
_Avoid_: server, cloud backend, API service

## People

**Learner**:
The single person who owns and uses a Desktop App installation. A Learner has no account.
_Avoid_: user account, student, member, customer

**Developer Admin**:
A Dozu developer using admin tools during development. Never an end user of the Desktop App.
_Avoid_: admin, administrator, owner

## AI

**Provider**:
An AI service the Learner connects Dozu to, such as OpenAI, Anthropic, GitHub Copilot or a local model runner.
_Avoid_: vendor, LLM service, AI backend

**Provider Connection**:
The Learner's link to one Provider, made by signing in, entering an API key, or giving a local address.
_Avoid_: API key, integration, account

## Voice

**Voice Input**:
Speaking instead of typing: speech is turned into text on the Learner's computer and put in a box for the Learner to read, fix and send.
_Avoid_: dictation, voice chat, transcription (the Provider never gets audio)

**Reading Voice**:
The voice that reads an explanation aloud on the whiteboard. It is the Dozu voice if the Learner downloaded it, else a voice installed in Windows, else there is no sound and the captions follow a timer. A separate download from Voice Input.
_Avoid_: narrator, text-to-speech engine, tutor voice
