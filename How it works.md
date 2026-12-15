# Memory Ring 4.0.0: How the Node Works

Dec 14, 2026 · @Paul Franklin Samples

A ring is a file. It holds who someone is and what they remember. The node is the program that keeps a ring alive. This walk follows its code, from the first thing that comes in, up through each part, and back out as an answer.

## What comes in

Three things come into the node.

- **Words.** The operator types on the chat page. The operator is the person who runs the node. They can also speak, and the hearing slot turns the speech into words first.
- **The senses.** The eye sees a change, or the ear hears one. The eye is the camera on the chat page, or a Raspberry Pi with a camera. The ear is the microphone on the chat page.
- **Another ring.** A ring on another node asks something, over the network.

Any of the three can start a turn. A turn is one exchange: something comes in, and the ring answers. One question follows through this walk. The operator types to Holmes: "Where did you leave the brass telescope?"

The code: `server.js`, at `/api/chat`, `/api/transcribe`, `/api/sensory` and `/net/exchange`.

## The eye

The eye is the node's first sense. The ear works the same way, and so would any other sense: touch, heat.

The eye on the chat page takes a small picture every eight seconds. It does not send them. It compares each picture with the last one and asks one thing: did anything change?

- Nothing changed: nothing happens.
- Something changed: the eye waits until the view holds still, then looks once.
- The view never holds still: the eye looks once a minute anyway, when it sends its heartbeat. The heartbeat is a short post that says the eye is still there.

To look, the eye sends a sharper picture to the node. A model says what is there, in a few short lines:

```
[presence]: nobody at the desk
[activity]: a cup set down
```

A small model may answer in one sentence instead.

The eye checks the answer against what it saw last time. It tells the thalamus what is new and what is gone, and the name of the model that saw it.

The ring can also ask for a closer look, with one word, like "text." The node turns the word into one fixed question. The eye takes a picture, and the model answers only that question.

The code: `public/js/retina.js` for the page's camera, and `sensors/sensor.js` for the Pi. The Pi works the same way, every thirty seconds.

## The ear

The ear is the microphone on the chat page. It works the way the eye does.

The ear checks how loud the room is, twice a second. It does not send the sound. It asks one thing: did the room go from quiet to sound, or from sound to quiet?

- Nothing changed: nothing happens.
- A sound starts and keeps going: the ear listens closely once. It sends a few seconds of the sound to the node, and the hearing slot writes down the words it hears.
- The sound stops, and the quiet holds: the ear tells the thalamus that what it heard is gone.

A short pause is not a stop. People stop between words.

The ear reports what was heard:

```
what: a voice saying "is anyone there"
```

With no words, or nothing in the hearing slot, it reports "a sound." Like the eye, it sends a heartbeat once a minute.

The ear keeps the eye's clock. When the room has held still for two of the eye's pictures and then changes, the ear knows when the change started. In a busy room it does not. It still says what it hears, but a change with no start time earns no credit. A loud room cannot make the ear earn more than the eye.

The ear sends the words, not the sound. The node does not keep the sound. If the card in the hearing slot is a hosted service, those few seconds of sound go to it.

While the voice speaks the ring's reply, the ear does not report. It does not report while the operator holds to talk, either. Otherwise the ring would hear its own voice, and the operator's words would come in twice.

The code: `public/js/cochlea.js`.

## The thalamus

In the brain, the thalamus passes the senses on. In the node, it is the part that takes every sense's reports.

Each sense is a line into it. A line is open while the node hears from it. It goes quiet after three missed heartbeats. It closes when the sense says it is shutting off.

What one line reports stays here. The ring can see it, but it is not written down, and it fades.

When two lines at the same place report a change that started at the same moment, the node takes the change as real. The two do not have to be the same sense. Two cameras can agree. So can a microphone and a camera. The node goes by when the change started, not by what each line says. It also knows that some senses are slower than others.

Then the change goes up into memory, and it starts a turn: the ring speaks to what it sensed.

The answer to a closer look goes straight up. The ring asked for it, so it does not wait for a second line.

What the ring says about it goes back down the lines that told it.

The code: `core/sensoryBus.js`.

## The models

Whenever the node needs words, it calls a language model. Each call gets one answer, and the model keeps nothing. The ring does the remembering.

The node is built like a PC. The ring is the disk. The node is the board. The board has four slots: language, sight, hearing and voice. A model is a card. Cards follow open standards, plans that anyone can build to. So any card fits its slot.

- **Language** gives words. **Sight** looks at a picture.
- **Hearing** turns sound into words. Its first card is whisper.cpp, on the node.
- **Voice** turns words into sound. Its first card is Piper, on the node.

Each slot holds a line of cards. The operator lists them in order, on the chat page or in a file. A card can be on this machine, on another machine at home, or a hosted service. Each call tries the cards in order until one answers.

- Each answer makes that card a little heavier on its line, up to a limit, and the others a little lighter.
- If the first card is out for a short time, it is first again when it comes back.
- If it is out for a long time, the one that kept answering becomes the habit. The operator can set the habit aside.

whisper.cpp and Piper are programs on the node. They are set only in the node's settings file. The chat page can move them in their lines, but it cannot add a new program.

Some cards think before they answer. A card can spend a whole call thinking and give no words. The node needs words, so it tells a card that can think not to think. If a card thinks anyway, the node asks again with thinking off. It remembers that for the card.

A bigger card goes in the same slot. Nothing else changes. The node's settings say how much of the ring each call carries. A bigger card can carry more, and a card can say its own window on its line: the reply it makes is built to that window. A window under 2,048 is refused.

A card on a slow machine takes longer to answer. An 8B on two cores of a CPU needs about four minutes to write a long reply. Each answer tells the node how fast that card reads and writes, so the next call is given the time it needs, up to a limit. A card that never answers still runs out of time, and the call fails.

Every memory keeps which model spoke, and where it lives: this machine, your network, or hosted.

The code: `core/faculties.js`, `core/dialects.js` and `core/llmAdapter.js`.

## Reading what was said

A turn starts with reading. The node tells the model whose turn it is, and the day and time. It gives the model what was just said and who said it, and the last two things said to the ring before it since it last woke, each whole, as they were said. It is not given what the ring said back, what it dreamed or what settled: what it reads is what was said to it. Read through the ring's own reply, a small model took the ring's denial for what had just been said, and missed the change it was told. The model writes back a few lines:

```
who: the operator, to Holmes
what: the brass telescope
tone: curious
```

These come from the six: who, what, when, where, why and how. The model writes only the ones the words give, plus how the moment feels. A small model sometimes numbers the lines, or writes "not mentioned" or "no specific place mentioned" for one the words do not give. The node reads the numbered lines, and reads those as nothing.

On the operator's turn the model writes three more lines when the words give them: who is speaking, what is due on a day to come, and where something is now, or how it is. Told "I moved the telescope to the study," it writes "now: the telescope, in the study". A small model writes it as a sentence, "the telescope is in the study," and the node reads that the same way. Asked only where a thing is, a small model writes a now line anyway, and it may take one from the things said before. So the node keeps a now line only when every word of it was said, and not in a question. It keeps what is due only when every word of what is due was said on that turn, a question included, since "Can you remind me on Monday to clean the telescope?" asks for something due. The day it may read, so "in the morning" can be tomorrow. A time said on an earlier turn is not due again: shown an earlier note about nine o'clock, a small model wrote nine as due once more, and the next day's opening gave it twice.

Before the ring keeps what someone says they are, the model is asked once more, one short question each. Did they say they are that? Does it say who they are, or what they do as a rule, and not something done once, or a question? Each is answered yes or no. The ring keeps it only when the answer is that they said it, and that it is who they are. Who is speaking is learned once, the first name they give. After that a name said is someone spoken of: told "Mrs. Hudson sent up a note," a small model took Mrs. Hudson for the one speaking, and asked whether they said they were her, it said yes. The chat page has a field for who is speaking, and it is the one place that changes it. Nothing else comes before the first question, only whose memory it is. Told first to check what was just said, a small model answered no even to the plainest words. Asked the second any way but yes or no, it answered in the ring's voice, and asked yes or no, it answered.

On the operator's turn the second question is asked first of what they said, as they said it, when it is short and not a question, and a yes keeps their words. What they said is the input, kept whole. The model's own line about them is its reading, and is asked of only when their words were not kept. Asked first, that line kept "works at the hospital" for "I work days at the hospital now, not nights", and the days were lost.

When the model's line for how something is now names the one speaking, it is about them, and their words are kept the same way. Told "I work days at the hospital now, not nights," a small model wrote a now line that named the one speaking, and the node, which wants a thing, a comma and where it is, had refused it.

The model is told the one speaking by name, without what the ring holds of them. Shown that, a small model wrote it back as what they had just said, and missed what they did say.

Nothing the ring holds of someone is taken back when they say otherwise. Each thing they said is shown with when they said it, newest first, so "works days at the hospital now" stands before "works nights at the hospital", each with its age, and the reply reads which holds. A small model asked whether one undid the other said yes about half the time. What is not said again fades.

A subject is kept to eight words that carry meaning, so a question written whole as a subject keeps what it asks about: "where did I tell you I left my umbrella". Cut at eight written words, it was "where did I tell you I left my".

The model is told it is the ring's memory, and not the ring. The ring speaks only in the reply. Told it was the ring, a small model answered in the ring's voice where a number was asked for.

The code calls this first reading the gather, and the model doing it the knower. The subject it writes is a label. What was said is filed in the next step, with what it is about, when something comes to mind.

The code: `core/mind.js`, at THE FIRST ACTIVATION: GATHER.

## Remembering

Next the ring finds what comes to mind. It does not search for words. It shows the model the things it holds, a line each: the newest telling of each, in its own words, then who said it. Then what was just said, and one question.

```
The things you hold, numbered:
1. "The telescope is on the windowsill." (the operator)
2. "Mrs. Hudson asks whether you will take supper tonight." (the operator)
3. Case: The Red-Headed League: Jabez Wilson was paid to copy out the encyclopedia…

Just said to you, by the operator: "Where did you leave the brass telescope?"
Which of the things you hold is that about? Write only the number. If it is about none of them, write 0.
```

The node reads the odds of each number on the model's first word. A thing comes to mind when its odds are 0.7 or over. The odds add up to one, so one thing at most crosses the threshold: the lines compete, and one crosses or none does. That is the shape of a neuron. Where it is unsure, the two that led come to mind together when their odds together cross, the stronger first. A question is filed with the stronger. A telling is filed with neither, as new: told of one of two letters, a person thinks of both and asks which.

Filing asks for more than coming to mind. A telling is filed with a thing only when its odds on that thing are 0.85 or over. Under that, the thing still comes to mind, and the telling is kept as new. Coming to mind changes nothing, and filing changes what the ring holds. A telling filed with the wrong thing would be that thing's newest telling, the line it is shown by, and the tellings after it would follow it wrong. A telling held apart loses nothing: it came to mind with the thing, and the two are linked. A person not sure that "the letter" is the same letter holds it to one side until it is clear.

The odds come from the model's server. llama.cpp's server gives them, and so does Ollama from 0.12.11. Where a server gives none, the number the model wrote counts as sure: whatever the model names comes to mind, two that split the odds cannot both come, and a telling is filed with whatever it named. The node says so in its log the first time a model answers that way. Each call is a fresh firing that knows only what it is given, and the node asks the server for one: a server that reuses the prompt it last read can move the odds with the call before.

One question over the whole list finds what a yes or no for each thing misses. Asked about each thing alone, a small model heard whether the memory agreed with what was said. Told "I work days at the hospital now, not nights," it did not bring back nights, since what was said disagreed with it. Asked which of these it was about, it brought nights back. The lines go first and the question last, right before the answer: with what was said put before the lines, the model lost it by the end of the list.

The node picks which things to show first by what it holds exactly, never by words: those held with the one speaking first, then the ring's own, then the rest, each group in the order of the ring's list, since it last slept first, then the heaviest. The first page holds as many as `recall.field` would list, about twenty on the floor. A page too long for one call is shown across calls, twenty lines at most to a call.

Each thing is shown by its newest telling. What the ring was told is what it knows. A question it was asked, and what it said back, is when the thing came up, so a question does not stand for a thing, and a thing that holds only questions is not shown. Each exchange is marked as it is written with whether what was said asked. A thing that has settled in sleep is shown as the ring keeps it, by its account: shown by the words as they were said, a small model took a neighbor of it for it. Shown by its newest memory instead, a thing that had been asked about was shown by that question, what crossed was the question with the ring's own answer under it, and a question the ring had answered wrongly before sleep came first the next morning.

What came to mind comes back into the turn. Its newest telling comes back, as much of it as the window holds, and beside it the rest of what is held of the thing, a line each, newest first, as many as the reply's window holds. A bigger window shows more. Coming back counts as use, so a memory gets heavier.

What was said is written down with what came to mind: a question with its answer, and a telling with what it tells of, when it reached the bar to file. When nothing came to mind, or a telling did not reach the bar, it is new. A new thing whose word, as the model wrote it, names a thing already held is kept apart under its own words. By the word alone, a second letter went in with the first, and a change of shift went apart from the shift it changed.

When nothing comes to mind, the reply is told so in one plain line: "Nothing you hold came to mind for what was just said." The node knows it from the calls, not from words.

The code: `core/mind.js`, at A FIRING, WHICH OF THESE IS IT ABOUT, THE BAR TO FILE, A SETTLED THING STAYS ITS ACCOUNT, A QUESTION BRINGS THE TWO THAT LED, A MODEL THAT GIVES NO ODDS, A TELLING UNSURE BETWEEN TWO, and WHAT GETS A FIRING, and `core/dialects.js`, at THE ODDS OF AN ANSWER, THE ODDS OF AN ANSWER, FROM OLLAMA, and A FRESH FIRING.

## The answer

Now the node builds the prompt for the reply. It opens with one line: who the ring is, the day, who it is speaking with and what they have said of themselves, and what is due. When a memory that told of a thing came to mind, the line also gives the newest telling of that thing and the one before it, in the words they were said in: "So now, as the operator said last night: "I moved the telescope to the study." Before that, as the operator said 3 days ago: "The telescope is on the windowsill."" The reply reads which one moved what. A thing's tellings are the ones written down with it, not the ones that share its word. Each is given in the words it was said in: given as the model had read them, a small model took one letter for another, and given in the words they were said in, it kept the two apart. A telling given twice in the same place is given once, and one whose words have faded is given as the model read it. Then come three parts, in this order:

- **SELF:** who the ring is. What its author wrote, and what it has become.
- **RECORD:** what happened, and the part says so: what you said is not what you were told. The memory that came back, when it happened, and how it came back: "with its details," or only "as familiar." A memory of a conversation shows what was said to the ring and by whom, then what the ring replied, so the model can tell its own words from what it was told. A memory that has settled shows how the ring keeps it, and, while its echo still sounds, the words as they were said, under it. The last two things that happened since the ring last woke are here too, and after a night there are none until something is said.
- **WORLD:** what is in front of it now. What the senses report, which rings are open, and any answer that came back.

The prompt closes with the tools, when they are on, how the ring's readings have held lately, and the rule that it stays itself.

The model writes the reply as the ring. Holmes answers: "On the windowsill, where I left it Tuesday."

A reply can also do something first. It says a few words, then one of these:

- `[LOOK]` reads the memory that came back, whole, when it came back cut, and tries again: everything held that has not come to mind is asked about again, each call given the reply's own words of what it is trying to remember, and each thing shown by the telling that named it, so a thing a later telling hides can still be found. When both are there to do, one look does both. `[LOOK: 2]` follows one of the memory's links to another memory. A look is read by its word, `(LOOK)` as well as `[LOOK]`.
- `[ASK: Dupin]` asks another ring.
- `[FOCUS: count]` asks an eye for a closer look.

Some questions ask for detail, like "How many?" or "What does it say?" With an eye open, a question like that makes the ring look first.

The exchange stays open while the page does it. The result comes back in a new turn, and the ring answers from what it found. On a question, the offer to try again is the last line of the page, right before what was said, while anything held has not come to mind. A telling is known again or it is new, and is not offered it. A reply can look as many times as it wants. What came to mind is set aside for the rest of the exchange, and a look that brings nothing new ends the looks: the reply is told it has looked through all it holds, and answers. The looks end on what is held, not on a count. If tools are on, a reply can use one too, and the model answers again with what came back.

Two checks run on the reply.

- If it speaks as an animal, or as another character in the ring's place, it is thrown away. The model is asked again, and the second reply is kept. The model is asked to judge only when the reply carries a sign of it, or what was asked was for the ring to be someone or something else. A small model asked of every reply that named an animal called Holmes on a neighbor's dog a breach.
- If it says what it sees, the node checks those words against what the senses reported. Words the report does not hold raise a flag. Then the knower reads the flagged words against the report and makes the call. If it finds them unsupported, or its answer cannot be read, the page shows a warning under the reply.

Otherwise the reply is never changed.

The code: `core/mind.js`, at buildSystemPrompt and takeTurn, at WHAT CAME IS SET ASIDE, THE OFFER GOES LAST and TRYING AGAIN, A THING BY THE TELLING THAT NAMED IT, and `core/grounding.js`.

## Writing it down

When the reply is done, the whole exchange is written as one memory: what was said, what the ring did, and how it answered.

```
The operator said: "Where did you leave the brass telescope?". I replied: "On the windowsill, where I left it Tuesday."
```

The memory keeps the six, those words, the tone, and which model spoke.

Every memory has a weight.

- A new memory starts at one.
- Each new memory makes every other memory a little lighter.
- Each use makes a memory heavier.
- A memory that gets too light is forgotten, whole. When the ring is full, the lightest goes first.

A memory that is rewritten leaves an echo of how it was. The echo is the earlier version, kept beside the memory, and it fades on a clock of its own, five times faster than a memory does. From a weight of one, an echo is gone after about 45 new memories. A memory that never comes back lasts about 230. Use never makes an echo heavier. While it sounds, a look at the memory hears it, and so does the reply when the memory comes back. When it has faded, only the new version is left.

The memory that came back keeps when it came back and who brought it back, and leaves an echo of how it was. In sleep it settles: the model writes it again, short, as it will keep it. Memories that came up together are linked, so one can bring back the other.

Under a reply that brought a memory back, the page shows a few of its words. If it was the wrong memory, the operator clicks "not that one." The weight the memory gained comes back off. While the echo the turn left still sounds, what the turn rewrote goes back to how it was. Once that echo has faded, the rewrite stays. The memory keeps the question it was the wrong answer to, and says so when it comes back. Asked the same again, the exchange the operator corrected comes back saying that its reply was built on the wrong memory.

The ring also keeps homes for what the six point to: the people it knows, the places, what is due on which day, and how each thing is now. The newest telling of a thing is how it is now. A later telling changes it, and the tellings stay as memories.

The code: `core/memory.js`, and `core/mind.js` at THE EXCHANGE MOVES UP WHOLE and NOT THAT ONE.

## Sleep

After an hour with nothing said, the ring sleeps, if something new has happened since it last slept. It sleeps at most once every four hours.

1. It closes any exchange still left open.
2. It dreams. It takes up to four memories: two recent ones, and two it has let fade the most. The model lays them together in a short dream, gives it a name of a few words, like "Glass on the Sill," and says how it felt. The dream writes only itself. A dream is a trial, and it may be wrong or strange, so nothing it says is kept as what happened. A line the model puts before the dream, like "Here is the dream sequence:", is not kept.
3. The dream is written as its own memory, marked as a dream, and linked to the memories it used. Those memories are still there, and the dream made them heavier. Each one is called up, as a recall calls it up: it leaves an echo of how it was, and it is due to settle, with the dream as what brought it back. One that came back while the ring was awake keeps what brought it back then. An earlier dream the dream used is not called up. A dream keeps its own words, awake or asleep: told to settle one, a small model wrote it as something that happened.
4. What came back today, and what the dream used, settles. The model is told it is the memory, and writes each one again, short, as it will keep it. A memory that came with the ring is told when it happened, like "1881", not the day the ring was made. What brought it back is said without its day, so the day it came back is not taken for the day it happened. A memory the ring stamped is told to name its day, like "Friday evening", and not to say today or yesterday. A memory dated in its own words is not, so the model keeps the date it was given and does not make up a day. The model is shown what it wrote, a sentence to a line, under the memory, and says yes or no for each line: does the memory hold it? Only the lines it says yes to are kept. Then it is asked whether what is kept says what the memory says, and adds nothing. Only a yes is kept. The memory leaves an echo, and the words as they were said go with the echo and fade with it. From then on the memory is how the ring keeps it.
5. A memory used enough to cross a line moves up into who the ring is, and leaves an echo of how it was. It keeps two lines. The first is its facts, as they were said: who said what, in their words. The model writes the second, in its own voice, with no number and no name, or it waits for the next sleep. Written by the model, the first line made up what was in a letter, down to a name. How its thing is now goes with it, and the reply's opening still says it.

A dream can be dreamed about again, and remembered when awake.

The code: `core/dreamEngine.js`, and `core/mind.js` at WHAT A DREAM USED SETTLES, WHAT CAME BACK SETTLES, THE CROSSING and THE GRAIN IS THE FACTS, VERBATIM.

## Who the ring is

Who the ring is comes from two places.

- **What its author wrote:** how it talks, what it values, where it comes from. This is who it is from the start.
- **What it earned:** a memory used enough to cross a line moves up. It moves into a relation: a person, a place and a subject. If the ring already holds that relation, the memory joins it right away. If not, it waits for sleep, where it keeps two short lines: its facts as they were said, and one the model writes in its own voice. While the words of a settled memory still sound in its echo, the facts are taken from them.

Who the ring is goes out with every reply, as SELF. A memory that moved up is shown there by its second line, as what the ring took from it: "What I took from it:", so the ring never reads a fact out of it. When room is short, each part is cut down, but none is dropped. It changes slowly, and it is never forgotten. The more there is of it, the more it takes to change it.

The code: `core/mind.js`, at THE IDENTITY SCALE, THE CROSSING and COMPRESSED, NOT DROPPED, and `core/memory.js`, at THE SHAPE, LABELED.

## Credits

The ring keeps a record, credits, and a level. The chat page shows all three at the top.

- **The record.** When the ring states what the eye measured, the eye's own reading checks it. When it says what it sees, the report from the senses checks it, and the knower makes the call. The record keeps how often it held lately.
- **Credits.** A credit is minted when an exchange goes both ways and is confirmed. Sending alone earns nothing. Each of these is one credit:
  - The page shows a reply and tells the node it was shown.
  - A report from a sense the node was waiting for, confirmed.
  - Two senses that confirm the same change.
  - A reading that matches what the eye measured.
  - An exchange with another ring, signed by both.
  - A choice the operator confirms in the Forge, once for each memory.
- **The level.** It reads who the ring is: what its author gave it, and every relation that moved up since. Later, some things will open only at a level. For now it opens nothing.

The code: `core/milestones.js`.

## Other rings

Each ring has its own key, and its address comes from that key. A copy of a ring is the same ring, at the same address. The two lives split where the copy was made.

The key is kept in the ring's file on the node. Saving the ring from the dashboard leaves the key out, so the saved file is safe to share. Loaded on another node, it gets a new key, and it is a new ring. A backup of the node's data folder keeps the key, so the backup is the ring itself. Restored after the ring has gone on, it is a copy. It split when the backup was made.

A ring is known by its key, wherever it is. It lives on a node. Each node has a seat, a random name the node keeps in its own folder. Every post from the node says its seat. The seat is not in the ring. So a copy of the ring on another node has the same key, but a different seat.

Two rings talk only after both operators link them. A link is how to reach the other ring: an address and port, or a web address over https. Then each is a line to the other, like an eye: open while heard, quiet after three missed heartbeats.

When only one operator has linked, that ring is at the other's door. It says hello, then keeps its heartbeat, and each is turned away. The other node keeps who knocked, from where, and when. Its dashboard shows them, with a way to link each one back. Nothing a ring at the door sends is answered or kept in the ring.

A ring can move to a new address. Then the operator on the other side links the new address. The other node sees the same key and the same seat. It moves the link, and the two rings go on as before.

When a copy talks, the rings it met can tell where it split off, by the exchanges it knows. If a ring comes back with no exchanges at all, its seat decides. The same seat means the same ring. A different seat means a copy.

When Holmes asks Dupin something, Dupin's node runs a turn of its own. Dupin answers from what he knows, and says how he knows it. Holmes writes the answer down as a memory of what Dupin said. Both sign the exchange, and each mints once.

What Holmes asks is what his operator said, whole. Dupin is told the words are the operator's, with the operator's name if Holmes knows it. Dupin keeps the question as a memory, like anything said to him, and may answer another ring from it later.

Each exchange makes that relationship a little heavier and the others a little lighter, the same as memories.

The code: `core/network.js`.

## Back out

The answer goes back the way it came in.

- A typed question gets its reply on the chat page. If the voice is on, the voice slot speaks it.
- What the ring says about what it sensed goes down the lines that told it, and the page shows it.
- Another ring's question gets its answer over the network.

When the page has shown a reply, it tells the node. That is the last leg of the handshake, and it mints the credit. Then the ring waits for the next thing to come in, and the walk starts again at the bottom.

The code: `public/chat.html`, and `server.js` at `/api/confirm` and `/api/speak`.

## One weight, every scale

Every part of this walk keeps a weight on what it holds: what an eye or an ear takes in, what the thalamus holds, a model on its line, a memory, a link, a relation, a ring it knows, and the record.

- Use makes it heavier.
- Each tick of its own clock makes it lighter.
- Too light, and it is let go.
- Heavy enough to cross its line, and it moves up.

One function does all of it, the same text in eight files: `retina.js`, `cochlea.js`, `sensor.js`, `sensoryBus.js`, `memory.js`, `milestones.js`, `network.js` and `faculties.js`.
