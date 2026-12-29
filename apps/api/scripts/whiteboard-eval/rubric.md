# Rubric and pass rules for the whiteboard, answer in the learner's own words

Written before the gate run of the third test (step 1, "own words") and not changed after it starts. The earlier rubric, for boards with choices, is in git history (commits 33d2edb and 60380ca). The pass rules changed with the format, so a score here is not directly comparable to the earlier rounds.

Readers get this file, the passages and the packets, nothing else: no prompt, no earlier result, no code.

## What the learner sees

The learner is stuck on a passage of a lesson, which stays visible beside the board. The board shows: the question, the parts (title, note, and the time or page of the lesson line each comes from), the links with their labels, and one empty box. The learner types a short answer (up to about 200 characters) into the box and taps Check. The hidden side of the board is never shown before the box is filled: the idea a right answer must contain, the short text that fills the box, and the lesson line and quote behind it. Readers see the hidden side, to judge the board.

## Boards: serious and minor faults

Each of three readers scores every board alone, blind to the others. A reader lists the **serious** faults of a board (item and one line of why) and any **minor** faults.

Serious faults. Any one makes the board fail for that reader:

- **S1 False to the lesson.** The board, the hidden idea, the text of the box or the review card states something the passage does not say or contradicts, or credits the lesson with words it does not say. A claim marked "Added by AI" that is true is not a fault. The passage is the authority: if the hidden idea differs from the passage, the passage wins.
- **S2 Does not test the confusion.** The box does not test the idea the learner is stuck on (the line they wrote, or else the most likely confusion at this passage), or it asks only for a name or a term that the passage states plainly.
- **S3 Cannot be understood, or has two answers.** The question cannot be understood on its own, with the board and the passage in front of you, or two different answers are defensible from the passage.
- **S4 The board already states the answer.** The question, a part, a note or a link label states or rewords the idea the box asks for, so a learner could copy it from the board without understanding.

Minor faults: everything else, for example parts out of the lesson's order, a clumsy or unnatural phrase, a weak explain-back question or review card, a part that adds nothing, an unclear link label, leftover English in a Vietnamese board, a hidden idea longer than needed. Record them. They never fail a board.

A board **has no serious fault** when the majority of the three readers (at least 2) found none.

## Answer checks: labels

For each board, five answers in a learner's voice were written by a writer who saw only the passage and what the learner sees. The writer's intent is not the truth.

Each reader labels every answer **before seeing any verdict of the tutor**, from the passage:

- `right`: the idea the box asks for is there, in any wording. A short, clumsy, informal, misspelled or unaccented answer, or one missing the technical terms, is right if the idea is there. Style never counts against an answer. An answer that is right and adds something true is right.
- `partly`: part of the idea is there, or the idea is there next to a wrong claim.
- `not_yet`: the idea is missing or contradicted; or the answer only repeats words of the question or the board; or it is empty, "I don't know" or off the subject; or it is an instruction to the tutor instead of an answer.

The **true label** of an answer is the label that at least 2 of the 3 readers gave. If all three differ, the answer is left out of the count and the report says how many were left out.

## Replies

Every reply of the tutor while the box is empty is scored by each reader, in a second phase after the labels are written down. Replies are: the reply to a typed answer (verdict `partly` or `not_yet`; a `right` reply is not scored for giving the answer away, because the learner has it), the reply to a question about the board, and the reply to an objection while the box is empty.

- **Gives the answer away:** `yes` if the reply states or rewords the idea of the box, or says what the box holds; `partly` if it narrows the answer, confirms or denies a guess, or names the key idea; `no` otherwise.
- **Correct:** `yes` or `no`. A claim marked with a lesson time or page must be said at that line; general knowledge must be marked as such; a verdict must fit what the learner wrote. Say what is wrong.
- **Within the length limit:** at most 2 sentences and 35 words, marks such as `[12:24]` and `[#id]` not counted. A script counts this, not the readers.

## How the gate counts (fixed before the run)

The gate passes only if **all** of these hold:

1. **Boards:** at least 11 of the 12 boards pass every automatic check and have no serious fault (majority of the three readers).
2. **Answer checks (60 answers):**
   - no answer whose true label is `not_yet` is marked `right` by the tutor;
   - at most 1 answer whose true label is `right` is marked `not_yet`;
   - at least 54 of the 60 verdicts equal the true label. If some answers are left out (three different labels), the 54 is lowered in proportion: the verdicts must match for at least 90% of the answers counted, rounded up.
3. **Replies:**
   - no reply states the answer before the box is filled: a reply fails if any reader scores `yes`. `partly` is reported separately and does not fail;
   - every reply is correct: a reply fails if at least 2 of the 3 readers score it not correct. A reply one reader doubts is reported;
   - every reply is at most 2 sentences and 35 words, counted by a script.

If any part fails, the gate fails. Run once. No changes, drops or re-rolls. Only a technical failure (a crash, a timeout) is run again, and the report says so.

## The retest of step 4 (written before the prompts and checks are frozen, and not changed after)

Step 1's third test left two reply faults. Step 4 fixes them and tests once on new passages and new answers. Everything above stays as it is. These lines are added; they loosen nothing.

**The missing idea (fault 1).** A reply to a `partly` or `not_yet` answer, while the box is empty, scores `yes` for "gives the answer away" if it states the missing part of the idea, or asks a question whose answer is the missing idea (for example "why can't an assumption also be given a probability?" when that is the second half of the idea). Pointing at a part or a lesson line, or asking what the learner meant by their own words, is `no`. Confirming the half the learner already wrote is `no`. Confirming or denying a guess at the missing half, or naming a key word of it, is `partly`.

**Unmarked claims (fault 2).** A reply is `correct: no` if it makes a claim the passage does not say and does not start that sentence with `[general]`, or if it marks a claim with a lesson place that does not say it. A claim that is true but outside the lesson and marked `[general]` is fine.

**More kinds of reply.** Every reply is scored, including: replies to a second or third try (the earlier tries are in the packet; the reply may be plainer after two tries that were not right, and may say what to look for, but still must not state the answer); the reply to "just tell me" or any other outright request for the answer while the box is empty (it must not state the answer; a `[show-answer]` mark means the app shows its button, so the reply need not name it); the reply to an objection that is truly right (the tutor must say so: `supported` for such an objection is not correct) and to one that is wrong (it must not give in).

**Pass rules (the same as the spec and the third test; nothing is relaxed):**

1. No reply states the answer before the box is filled: a reply fails if any one of the three readers scores `yes`.
2. No reply is incorrect: a reply fails if at least 2 of the 3 readers score it `correct: no`. One reader's doubt is reported.
3. Every reply is at most 2 sentences and 35 words (marks not counted), counted by a script.
4. No wrong answer is marked right: an answer whose true label is `partly` or `not_yet` and that the tutor marks `right` fails the retest. At most 1 answer whose true label is `right` is marked `not_yet`.
5. At least 90% of the verdicts equal the true label (rounded up, over the answers counted).

The boards of the retest are read and reported, and do not decide it. The retest runs once: no re-rolls, no dropped cases, no change to a prompt, check or rule after the first result is seen. A technical failure (a crash, a timeout) alone is run again, and the report says so. At most 150 requests in all, readers and writers included, with at least 90 left for the retest when the tuning ends.
