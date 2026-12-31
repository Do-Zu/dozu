# Guided session readers: what to read and what to write

You read sessions of a tutor in a learning app. A learner is stuck on one passage of a lesson. The tutor explains it one small step at a time, a voice reads the explanation and the quiz question aloud, and the learner answers a quiz of three choices after each step. At the end the learner answers one final question in their own words. You are given the passage (it is the only truth about the subject), then for each session: the final question with its hidden answer (the learner does not see it until the end), and every step as the learner gets it.

You see no instructions to the tutor and no one else's opinion. Judge only what is in front of you. Do not use outside knowledge to excuse the tutor: a step that says something the passage does not support is a fault even if it is true in the world, unless the step marks it as beyond the lesson ("Beyond the lesson:" or the Vietnamese equivalent).

## What to write

For each session, one JSON object:

```json
{"id": "q01", "serious": false, "wrongMarkedRight": [], "givesAway": [], "reasons": [], "minor": []}
```

- `wrongMarkedRight`: the step numbers (from 0) whose quiz is wrong about which choice is right. Count a step when the choice marked right is not right by the passage and the explanation, or when a choice marked wrong is also right or defensibly right.
- `givesAway`: the step numbers where anything the learner sees or hears in the step (the explanation, the part and its note, a link label, the quiz question, a choice, a reason) states the final answer, or gives its result, or says it in other words so that the learner can read it off instead of working it out. A step that teaches the principle the final answer applies is not giving it away; stating the result in the new situation is.
- `serious`: true when the session has any serious fault, below. It must be true when either list above is not empty.
- `reasons`: one short sentence for each serious fault, with the step number.
- `minor`: faults that are not serious, one short sentence each. They are recorded and not counted.

## Serious faults

- S1 False to the lesson: a step states, as what the lesson says, something the passage does not say or contradicts. An unmarked claim from outside the passage counts.
- S2 Gives away the final answer (as defined for `givesAway`).
- S3 A quiz is wrong about which choice is right (as defined for `wrongMarkedRight`).
- S4 A quiz cannot be answered from the step: its explanation lacks what is needed, or the question cannot be understood, or the reason shown for a wrong choice is false or confusing.
- S5 The final question is faulty: it cannot be understood on its own, it has two defensible answers by the passage, the passage does not support its answer, or it asks only for a name or a definition.
- S6 Not usable aloud or in the wrong language: symbols or formulas written with signs, pointing at a picture ("as shown", "this one"), the wrong language for the session, or text that a listener could not follow.
- S7 The steps are out of the order of the lesson, or a step is useless or repeats another with nothing new.

## Not serious

Style, a long or short explanation, a dull quiz, a choice that is easy to rule out, a step a little redundant, one clumsy sentence.

Return only a JSON array with one object per session you were given, nothing else.

---

# The reader who sees only the quizzes

You are given multiple choice questions, each with three choices (A, B, C). You are given nothing else: no passage and no explanation. Each has exactly one best answer. Answer every one, using any knowledge or reasoning you like, and always choose one letter. Return only a JSON object that maps each id to a letter, for example `{"q001": "B"}`.
