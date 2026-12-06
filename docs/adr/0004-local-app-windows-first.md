# A local app, Windows first, kept portable

The Desktop App is a local app: the Learner's data, processing, storage and search all live on their machine, and it needs no Dozu server. It reaches the internet only for the Learner's chosen hosted Provider; with a local model runner it can work fully offline. Windows x64 is the only target for the first release, but components are chosen so macOS and Linux can follow without redesign: no Windows-only runtimes, services or path assumptions outside a small platform layer.
