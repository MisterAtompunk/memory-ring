# Memory Ring 4.1.0: How the Node Works

Dec 24, 2026 · @Paul Franklin Samples

A ring is a file. It holds who someone is and what they remember. The node is the program that keeps a ring alive. This walk follows its code, from the first thing that comes in, up through each part, and back out as an answer.

## What comes in

Three things come into the node.

- **Words.** The operator types on the chat page. The operator is the person who runs the node. They can also speak, and the hearing slot turns the speech into words first.
- **The senses.** The eye sees a change, or the ear hears one. The eye is the camera on the chat page, or a Raspberry Pi with a camera. The ear is the microphone on the chat page.
- **Another ring.** A ring on another node asks something, over the network.

Any of the three can start a turn. A turn is one exchange: something comes in, and the ring answers. One question follows through this walk. The operator types to Holmes: "Where did you leave the brass telescope?" Holmes gets it wrong, is put right, and sleeps on it.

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

A bigger card goes in the same slot. Nothing else changes. The node's settings say how much of the ring each call carries, and a bigger card can carry more. A card's line can also say how big its window is, and the reply is built to fit it. A window under 2,048 is refused.

A card on a slow machine takes longer to answer. An 8B on two cores of a CPU needs about four minutes to write a long reply. Each answer tells the node how fast that card reads and writes, so the next call is given the time it needs, up to a limit. A card that never answers still runs out of time, and the call fails.

Every memory keeps which model spoke, and where it lives: this machine, your network, or hosted.

The code: `core/faculties.js`, `core/dialects.js` and `core/llmAdapter.js`.

## Reading what was said

A turn starts with reading. The node tells the model whose turn it is, and the day and time. It gives the model what was just said, and who said it. It also gives the last two things said to the ring since it last woke, each whole, as they were said. It does not give what the ring said back, what it dreamed, or what sleep has settled. The model reads only what was said to the ring. When a small model read the ring's own reply too, it took the ring's denial for what had just been said, and missed the change it was told. The model writes back a few lines:

```
who: the operator, to Holmes
what: the brass telescope
tone: curious
```

These come from the six: who, what, when, where, why and how. The model writes only the ones the words give, plus how the moment feels. The node reads the lines even when they are numbered, and a line like "not mentioned" counts as nothing.

On the operator's turn, the model writes three more lines when the words give them: who is speaking, what is due on a day to come, and where something is now, or how it is. Told "The cab is at the door," it writes "now: the cab, at the door". Written as a sentence, "the cab is at the door," it is read the same way. The node keeps a now line only when every word of it was said, and not in a question. When a line puts the ring right, the question it answers may name the thing (see Put right).

The node keeps what is due only when every word of it was said on that turn. A question counts, since "Can you remind me on Monday to clean the telescope?" asks for something due. The node may work out the day, so "in the morning" can mean tomorrow. The model also sees the last two things said, so it may see a time said before. That time is not due again.

Before the ring keeps what someone says they are, the model is asked two short questions. Did they say they are that? And does it say who they are, or what they do as a rule, rather than something done once, or a question? Each is answered yes or no, and the first comes with nothing before it but whose memory this is. The ring keeps it only when both answers are yes.

Who is speaking is learned once, from the first name they give. After that, a name is someone spoken of. Told "Mrs. Hudson sent up a note," a small model took Mrs. Hudson for the one speaking, and when asked whether they had said they were her, it said yes. The chat page has a field for who is speaking, and only that field changes it.

On the operator's turn, when what they said is short and not a question, the second question is asked first of their own words, and a yes keeps those words. What they said is the input, kept whole. The model's own line about them is only its reading, and it is asked about only when their words were not kept. When the model's line was asked about first, the ring kept "works at the hospital" for "I work days at the hospital now, not nights," and the days were lost. A now line that names the one speaking is about them too, so their words are kept the same way.

The model is told the one speaking by name, but not what the ring holds of them. Like the ring's own replies, that would be read as what was just said.

Nothing the ring holds of someone is taken back when they say otherwise. Each thing they said is shown with when they said it, newest first. So "works days at the hospital now" comes before "works nights at the hospital", each with its age, and the reply decides which holds. When a small model was asked whether one undid the other, it said yes about half the time. What is not said again fades.

A subject is kept to eight words that carry meaning. So a question written whole as a subject keeps what it asks about: "where did I tell you I left my umbrella". Cut at eight words of any kind, it would be "where did I tell you I left my".

The model is told it is the ring's memory, not the ring. The ring speaks only in the reply.

The code calls this first reading the gather, and the model doing it the knower. The subject it writes is a label. What was said is filed in the next step, with what it is about, when something comes to mind.

The code: `core/mind.js`, at THE FIRST ACTIVATION: GATHER.

## Remembering

Next the ring finds what comes to mind. It does not search for words. It shows the model the things it holds, one line each: the newest telling of each thing, in its own words, and who said it. Then comes what was just said, and one question.

```
The things you hold, numbered:
1. "The telescope is on the windowsill." (the operator)
2. "Mrs. Hudson asks whether you will take supper tonight." (the operator)
3. Case: The Red-Headed League: Jabez Wilson was paid to copy out the encyclopedia…

Just said to you, by the operator: "Where did you leave the brass telescope?"
Which of the things you hold is that about? Write only the number. If it is about none of them, write 0.
```

The node reads the odds of each number in the model's first word. A thing comes to mind when its odds are 0.7 or over. The odds add up to one, so at most one thing crosses that line. The lines compete, and one crosses or none does. That is the shape of a neuron. When the model is unsure, the two that led come to mind together if their odds add up past the line, the stronger first. A question is filed with the stronger one. A telling is filed with neither, as something new. Told of one of two letters, a person thinks of both, and asks which.

Filing asks for more than coming to mind. A telling is filed with a thing only when its odds on that thing are 0.85 or over. Under that, the thing still comes to mind, and the telling is kept as new. Coming to mind changes nothing. Filing changes what the ring holds. A telling filed with the wrong thing would become that thing's newest telling, the line it is shown by, and the tellings after it would follow it wrong. A telling held apart loses nothing. It came to mind with the thing, and the two are linked. A person who isn't sure "the letter" is the same letter holds it to one side until it is clear.

The odds come from the model's server. llama.cpp's server gives them, and so does Ollama from version 0.12.11. When a server gives none, the number the model wrote counts as sure. Whatever the model names comes to mind. Two things never come to mind together, and a telling is filed with whatever was named. The node says so in its log the first time a model answers that way.

Each call is a fresh firing that knows only what it is given, and the node asks the server for one. A server that reuses the prompt it last read can move the odds with the call before. Ollama always reuses the start of a prompt it has read, and cannot be told not to. A sure reading stays as it was, but a close one can move, so near a bar Ollama may come out the other way.

One question over the whole list finds what a yes or no for each thing misses. When a small model was asked about each thing alone, it heard the question as whether the memory agreed with what was said. Told "I work days at the hospital now, not nights," it did not bring back nights, because what was said disagreed with it. Asked which of these it was about, it brought nights back. The lines go first and the question last, right before the answer. When what was said came before the lines, the model lost it by the end of the list.

The node picks which things to show first by what it holds, never by words. Things held with the one speaking come first, then the ring's own, then the rest. Within each group, what came since the ring last slept leads, then the heaviest. The first list holds as many as `recall.field` allows, about twenty. A list too long for one call is shown across several calls.

The node reads only the first piece of the number the model writes. A model that writes a number like 12 in one piece can be shown twenty lines in a call. A model that writes it one digit at a time can be shown nine. The first time a list would hold more than nine, the node asks the model to write 17, once, and its log says which kind of model it is. A list answered by a model of the other kind is asked again, nine lines at a time.

Each thing is shown by its newest telling. What the ring was told is what it knows. A question it was asked, and what it said back, only mark when the thing came up. So a question does not stand for a thing, and a thing that holds only questions is not shown. Each exchange is marked, as it is written, with whether what was said was a question. A thing that has settled in sleep is shown the way the ring keeps it, by its account.

A line that doesn't name its thing gets the name in front. Say the ring is told "The letter is under the clock," then "It's in the desk drawer now." The letter's line is its newest telling, and nothing in those words says letter. So the line reads: the letter: "It's in the desk drawer now." (the operator). The same goes for what sleep wrote of a thing.

What came to mind comes back into the turn. Its newest telling comes back, as much as the window holds. Beside it comes the rest of what is held of the thing, one line each, newest first, as many as the reply's window holds. A bigger window shows more. Coming back counts as use, so the memory gets heavier.

What was said is written down with what came to mind: a question with its answer, and a telling with what it tells of, if it reached the bar to file. When nothing came to mind, or a telling did not reach the bar, it is new. A new thing is kept apart under its own words, even when the model's word for it names a thing already held. Filed by the word alone, a second letter went in with the first, and a change of shift went apart from the shift it changed.

When nothing comes to mind, the reply is told so in one plain line: "Nothing you hold came to mind for what was just said." The node knows it from the calls, not from words.

The code: `core/mind.js`, at A FIRING, WHICH OF THESE IS IT ABOUT, THE BAR TO FILE, THE PAGE FITS THE CARD, THE NAME IN FRONT, A SETTLED THING STAYS ITS ACCOUNT, A QUESTION BRINGS THE TWO THAT LED, A MODEL THAT GIVES NO ODDS, A TELLING UNSURE BETWEEN TWO, and WHAT GETS A FIRING, and `core/dialects.js`, at THE ODDS OF AN ANSWER, THE ODDS OF AN ANSWER, FROM OLLAMA, and A FRESH FIRING.

## The answer

Now the node builds the prompt for the reply. It opens with one line: who the ring is, the day, who it is speaking with and what they have said of themselves, and what is due. When a memory that told of a thing came to mind, the line also says how that thing is now, in the words it was told, by whom, and when:

```
You are Sherlock Holmes. It is Thursday night. You are speaking with the operator. So now, as the operator said Tuesday evening, 2 days ago: "The telescope is on the windowsill."
```

When an earlier telling had the thing somewhere else, or some other way, the line gives that one too, after the newest. The reply works out what changed. A thing's tellings are the ones written down with it, not the ones that share its word, and each is given in the words it was said in. Given as the model had read them, a small model took one letter for another. A telling that would be given twice in the same place is given once, and one whose words have faded is given as the model read it. Then come three parts, in this order:

- **SELF:** who the ring is. What its author wrote, and what it has become.
- **RECORD:** what happened. Its heading says so, and adds: what you said is not what you were told. It holds the memory that came back, when it happened, and how it came back: "with its details," or only "as familiar." A memory of a conversation shows what was said to the ring and by whom, then what the ring replied, so the model can tell its own words from what it was told. A memory that has settled shows how the ring keeps it, and, while its echo still sounds, the words as they were said, under it. The last two things that happened since the ring last woke are here too. After a night there are none until something is said.
- **WORLD:** what is in front of it now. What the senses report, which rings are open, and any answer that came back.

Near its end come the tools, when they are on, how the ring's readings have held lately, and the rule that it stays itself.

The model writes the reply as the ring. Holmes answers from what he was told: "On the windowsill, where I left it Tuesday." Nobody has told him it was moved.

A reply can also do something first. It says a few words, then one of these:

- `[LOOK]` does two things. When the memory that came back was cut, it reads it whole. And it tries again: everything held that has not come to mind is asked about again. Each call is given the reply's own words for what it is trying to remember. Each thing is shown by the telling that named it, so a thing hidden by a later telling can still be found. When both are there to do, one look does both. `[LOOK: 2]` follows one of the memory's links to another memory. A look is known by its word, so `(LOOK)` works as well as `[LOOK]`.
- `[ASK: Dupin]` asks another ring.
- `[FOCUS: count]` asks an eye for a closer look.

Some questions ask for detail, like "How many?" or "What does it say?" With an eye open, a question like that makes the ring look first, unless something it was told came to mind. Then it answers from what it was told, and can still look. Something it saw before does not count. A seeing is of its moment, so the ring looks again.

The exchange stays open while the chat page carries it out. The result comes back in a new turn, and the ring answers from what it found. On a question, while anything held has not come to mind, the offer to try again is the last line of the prompt, right before what was said. A telling is either known again or new, so it is not offered a look. A reply can look as many times as it wants. What came to mind is set aside for the rest of the exchange. A look that brings nothing new ends the looks: the reply is told it has looked through all it holds, and it answers. The looks end when there is nothing left to look through, not on a count. If tools are on, a reply can use one too, and the model answers again with what came back.

Two checks run on the reply.

- If it speaks as an animal, or as another character in the ring's place, it is thrown away. The model is asked again, and the second reply is kept. The model is asked to judge this only when the reply shows a sign of it, or when the ring was asked to be someone or something else. When a small model was asked about every reply that named an animal, it called a reply where Holmes mentioned a neighbor's dog a breach.
- If it says what it sees, the node checks those words against what the senses reported. Words the report does not hold raise a flag. When those words come from the ring's own story, the flag says so: the ring said something it knows of itself as if it had seen it. Then the knower reads the flagged words against the report and makes the call. If it finds them unsupported, or its answer cannot be read, the page shows a warning under the reply.

Otherwise the reply is never changed.

The code: `core/mind.js`, at buildSystemPrompt and takeTurn, at WHAT HE WAS TOLD STANDS THE GATE DOWN, WHAT CAME IS SET ASIDE, THE OFFER GOES LAST and TRYING AGAIN, A THING BY THE TELLING THAT NAMED IT, and `core/grounding.js`.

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

An answer the ring gave to a question stays open, whether it answered at once, after looking, or after asking another ring. An open answer fades on the echo's clock and never grows, so about 45 memories later it is no longer open. Until then, a later line can close it, and it does not become part of who the ring is.

The ring also keeps homes for what the six point to: the people it knows, the places, what is due on which day, and how each thing is now. The newest telling of a thing is how it is now. A later telling changes it, and the tellings stay as memories.

The code: `core/mind.js`, at THE EXCHANGE MOVES UP WHOLE and AN ANSWER STAYS OPEN.

## Put right

The operator puts Holmes right: "No, I moved it to the study."

The line is read and remembered like anything said. Then it is also read against what the ring said. The model is shown the open answers, newest first, each with what was asked, and one question:

```
The things you said, numbered:
1. Asked "Where did you leave the brass telescope?", you said "On the windowsill, where I left it Tuesday."
2. Asked "Who sent the telegram?", you said "Your brother sent it."

Just said to you, by the operator: "No, I moved it to the study."
Which of the things you said is that about? Write only the number. If it is about none of them, write 0.
```

At 0.95 or over, the line closes that answer. When it closes nothing, the model is shown only the questions the ring was asked, and asked one more thing, at the same bar: "Which of those questions does that answer?" A line that puts the ring right is often just another answer to the same question: "In the study." answers "Where did you leave the brass telescope?" The first question catches "Yes, that's right.", which answers no question. The second catches what the first misses. The bar is high because a wrong pair costs more than a miss. The answer would close on the wrong line, and the real correction, a line later, would find nothing open. A small model paired "The letter is from my brother." with "Where is the letter?" at 0.86.

A small model misses some. Shown six open answers, it closed the right one on most lines that said the answer, and on few that only implied it. "He died this morning." did not close "Gravely ill, I fear." With six open, it missed "Yes, that's right." too. Neither question catches a flat "You're wrong." A line that closes nothing is still kept as something the ring was told, and the answer stays open.

The ring can be asked the same thing twice, and then two answers to one question are open. The numbers compete in one call, so a model that can't choose between two lines that ask the same thing shares its odds between them, and neither reaches the bar. So the odds of the lines that ask the same question, in the same words, are added up. The answer that closes is the one the model leaned to most, or the newer on a tie.

A telling that was filed with nothing is filed with the answer it closed. What the eye sees is read the same way, and so is what another ring answered, and what the ring finds when it goes to look. A line closes the answer whatever the ring does next, even if its reply is to go and look. A question is never shown what the ring said, only what it was told. When it was shown its own answers, the ring said them back.

The correction names the telescope only the way the question did. The model reads it as "now: the telescope, in the study". Nobody said "telescope" just now, but the question it answers did, so the question's words may name the thing. How it is must still be said, and not in a question. Without the question's words, nothing said would name the telescope, and the reply's opening would go on giving the windowsill.

What the ring said, and what it was told, is what it expects. When a line closes an answer, the model can be asked whether the ring was wrong, and its yes is read by its odds. When the ring was wrong, the prompt for the reply says so:

```
[NOT WHAT YOU EXPECTED]
Asked "Where did you leave the brass telescope?", you said "On the windowsill, where I left it Tuesday." What you were just told doesn't fit that.
```

Nobody has to tell it. When its own look shows it wrong, the line ends "What your eyes just found doesn't fit that." What it was told can be read the same way, with its own question and bar.

Asked whether it had been wrong, a small model was hardly ever sure of it when it was. And it was sometimes sure of it when it was right: the ring had said a dentist came to the door that morning, and its eyes found an empty doorstep. Asked whether what it was told was wrong, it did the same. An empty doorstep says the man has gone, not that he was never there, just as the telescope was on the windowsill when the operator said so. So both readings ship turned off. A bar of 0.85 turns a reading on, and a bar over 1 turns it off.

Holmes replies: "The study, then. I stand corrected." The answer and the line that closed it become one thing to remember, a pair. The pair is said the same way wherever it shows: on the list of things held, in the prompt, and in what moves up.

```
Asked "Where did you leave the brass telescope?", I said "On the windowsill, where I left it Tuesday." The operator told me after: "No, I moved it to the study."
```

From then on, the telescope is listed by this sentence, before sleep and after. The answer gets one use, whether the line said it was right or wrong. Being put right is worth remembering, the way a toad stung once by a bee leaves bees alone. Each time the pair comes back, both get heavier. When the ring's own look closes an answer, the pair says so: I looked at the windowsill after, and saw: "a bare windowsill".

When one half of the pair comes to mind, the prompt gives the pair's sentence. It leaves out what Holmes replied when he was put right, and never offers it to read again. Offered it, the ring reread its own words and said them again. What the ring was told is shown from its start, up to 200 characters, and the rest is offered to read. A pair too long for its line is cut in what the ring said, down to 40 characters if need be, and never in what it was asked or told. Answers can run long. Cut at the end, the line would lose the correction, and the ring could not find it by its own words. So an answer that runs long is first asked for in a few words, and the pair says those, if most of them are words the ring said.

The operator can also put right what came to mind. Under a reply that brought a memory back, the chat page shows a few of its words. If it was the wrong memory, the operator clicks "not that one." The weight the memory gained comes back off. While the echo the turn left still sounds, what the turn rewrote goes back to how it was. Once that echo has faded, the rewrite stays. The memory keeps the question it was the wrong answer to, and says so when it comes back. When the same thing is asked again, the exchange the operator corrected comes back saying its reply was built on the wrong memory. If a telling closed an answer it was not about, "not that one" breaks the pair, takes the answer's use back off, and opens the answer again. It does the same for anything the ring's own look, or another ring's answer, had closed or shown wrong.

The code: `core/mind.js`, at AN ANSWER STAYS OPEN, WHICH QUESTION IT ANSWERS, HIS OWN LOOK IS A LINE TOO, WHERE THE TWO DISAGREE, WHAT IT WAS TOLD CAN BE WRONG TOO, HIS HALF GIVES WAY, HIS ANSWER, IN A FEW WORDS, NOT THAT ONE and NOT THAT ONE OPENS IT AGAIN, and `core/memory.js`, at THE QUESTION NAMES ITS THING and ONE SENTENCE FOR THE PAIR.

## Sleep

After an hour with nothing said, the ring sleeps, if something new has happened since it last slept. It sleeps at most once every four hours.

1. It ends any exchange still left open.
2. It dreams. It takes up to four memories: two picked at random from its fifteen newest, and the two it has let fade the most. The model lays them together in a short dream, gives it a name of a few words, like "Glass on the Sill," and says how it felt. The dream writes only itself. A dream is a trial. It may be wrong or strange, so nothing it says is kept as what happened. A line the model puts before the dream, like "Here is the dream sequence:", is not kept.
3. The dream is written as its own memory, marked as a dream, and linked to the memories it used. Those memories are still there, and the dream made them heavier. Each one is called up the way a recall calls it up. It leaves an echo of how it was, and it is due to settle, with the dream as what brought it back. A memory that came back while the ring was awake keeps what brought it back then. An earlier dream that the dream used is not called up. A dream keeps its own words, awake or asleep. When a small model was told to settle one, it wrote the dream as something that happened.
4. What came back today, and what the dream used, settles. The model is told it is the memory, and writes each one again, short, as it will keep it. A memory that came with the ring is told when it happened, like "1881", not the day the ring was made. What brought it back is said without its day, so the day it came back is not taken for the day it happened. A memory the ring stamped is told to name its day, like "Friday evening", and not to say "today" or "yesterday". A memory dated in its own words is not told this, so the model keeps the date it was given and does not make one up. Then the model is shown what it wrote, one sentence to a line, under the memory, and says yes or no for each line: does the memory hold it? Only the lines it says yes to are kept. Last, it is asked whether what is kept says what the memory says, and adds nothing. Only a yes is kept. The memory leaves an echo, and the words as they were said go with the echo and fade with it. From then on, the memory is how the ring keeps it.
5. Each answer closed since the ring last slept is shown to the model with the line that closed it, and the model says how that feels, in a word or two. The pair keeps the word, and its sentence ends with it: "Felt: chastened." Awake, the model never sees what the ring said back, so only asleep can it feel being put right. A feeling never changes a weight by itself (see Who the ring is). Sleep also writes each half of the pair again, on its own, and the words move to an echo, as with any memory. While the echo sounds, the pair's sentence is made of its words. After it fades, each half is told as sleep kept it, without quotation marks.
6. A memory used enough to cross a line moves up into who the ring is, and leaves an echo of how it was. An answer that is still open waits, since nothing has borne it out. What moves up keeps two lines. The first is its facts, as they were said: who said what, in their words. The model does not write this line. Left to write it, a small model made up what was in a letter, down to a name. A pair's facts are its sentence, with room for both halves. The model writes the second line in its own voice, with no number and no name, or the memory waits for the next sleep. How its thing is now goes with it, and the reply's opening still says it.

When a memory moves up, what the ring was told stays the fact. The two halves of a pair move up as one: when the second crosses, it joins the first, once, and counts as nothing new. What the ring was put right about is listed with the correction, and comes back with it, not only with the wrong answer. A question that joins a thing the ring already holds only marks when the thing came up. It is not what the ring knows, so only the lesson is said again. A thing keeps the newest thing the ring was told of it, whatever order its tellings moved up in. Once the thing has moved again, the line that had put the ring right is no longer told as news. When a thing is said again from something newer, sleep's account of the newer one comes with it.

A dream can be dreamed about again, and remembered when awake.

In the morning the operator asks the same question. The telescope comes to mind by its pair's sentence, with how it felt. The reply's opening line has the news, and what it replaced:

```
You are Sherlock Holmes. It is Friday morning. You are speaking with the operator. So now, as the operator said last night, 10 hours ago: "No, I moved it to the study." Before that, as the operator said Tuesday evening, 3 days ago: "The telescope is on the windowsill."
```

Holmes answers: "In the study, where you moved it last night."

The code: `core/dreamEngine.js`, at THE DRAW IS EVEN, `core/mind.js` at WHAT A DREAM USED SETTLES, WHAT CAME BACK SETTLES, THE PAIR'S TONE, THE CROSSING, THE GRAIN IS THE FACTS, VERBATIM and THE NEWEST TELLING STANDS, and `core/memory.js`, at A FACT THAT HAS MOVED ON.

## Who the ring is

Who the ring is comes from two places.

- **What its author wrote:** how it talks, what it values, where it comes from. This is who it is from the start.
- **What it earned:** a memory used enough to cross a line moves up. It moves into a relation: a person, a place and a subject. If the ring already holds that relation, the memory joins it right away. If not, it waits for sleep, where it keeps two short lines: its facts as they were said, and one the model writes in its own voice. While the words of a settled memory still sound in its echo, the facts are taken from them.

Who the ring is goes out with every reply, as SELF. A memory that moved up is shown there by its second line, under the words "What I took from it:", so the ring never reads a fact out of it. When room is short, each part is cut down, but none is dropped. It changes slowly, and it is never forgotten. The more there is of it, the more it takes to change it.

The parts of who the ring is can be wired to each other, as memories are linked. This ships turned off.

- **What fires them together.** Two parts that come to mind in the same turn. Also parts that felt the same: when the ring is put right and says, asleep, how that felt, the parts whose pairs felt the same way fire with each other. The line that put it right is the use. The feeling only says which parts it reaches.
- **What moves up.** A wire that gets heavy enough crosses, as anything does. Asleep, the model is shown the stories the wire joins, four at most, and writes one line in the ring's voice: what it does in all of them. SELF shows the line under "What I know of myself:", after what the author wrote and before what the ring took from any one story, in the room those already had. The line has no number and no name, or it waits for the next sleep, three times at most.
- **One part, one pattern.** A part joins a pattern when its wires to more than half of the pattern have crossed, and it stays with the pattern most of its wires go to. The line is written again when the pattern has grown to twice the parts it was written from.
- **What isn't borne out.** A pattern weighs what its heaviest wire weighs, and fades as that does. When its wires are gone it leaves, and its parts stay.

Two dials in `config.js` turn it on: `identity.wires`, how many wires each part keeps, and `identity.ceiling`, what a wire has to weigh to cross. At 0, as they ship, none of this runs.

The code: `core/mind.js`, at THE IDENTITY SCALE, THE CROSSING, WHAT THEY SHARE and COMPRESSED, NOT DROPPED, and `core/memory.js`, at THE SHAPE, LABELED and THE WIRE REACHES WHO IT IS.

## Credits

The ring keeps a record, credits, and a level. The chat page shows all three at the top.

- **The record.** When the ring states what the eye measured, the eye's own reading checks it. When it says what it sees, the report from the senses checks it, and the knower makes the call. The record keeps how often it held lately.
- **Credits.** A credit is minted when an exchange goes both ways and is confirmed. Sending alone earns nothing. Each of these is one credit:
  - The page shows a reply and tells the node it was shown.
  - A report from a sense the node was waiting for, confirmed.
  - Two senses that confirm the same change.
  - A reading that matches what the eye measured.
  - An exchange with another ring, signed by both. A hello mints once, when the two rings first meet.
  - A choice the operator confirms in the Forge, once for each memory.
- **The level.** It reads what the ring grew: every relation that moved up from its memories. What its author gave it is who it starts as, so every ring starts at Genesis. Later, some things will open only at a level. For now it opens nothing. It can be set to weigh instead of count, with `level.count` and `level.weight` in `config.js`. Then it reads how strongly what the ring knows of itself has been borne out.

The code: `core/milestones.js`, at THE LEVEL READS WHAT GREW and THE LEVEL CAN WEIGH.

## Other rings

Each ring has its own key, and its address comes from that key. A copy of a ring is the same ring, at the same address. The two lives split where the copy was made.

The key is kept in the ring's file on the node. Saving the ring from the dashboard leaves the key out, so the saved file is safe to share. Loaded on another node, it gets a new key, and it is a new ring. A backup of the node's data folder keeps the key, so the backup is the ring itself. Restored after the ring has gone on, it is a copy. It split when the backup was made.

A ring is known by its key, wherever it is. It lives on a node. Each node has a seat, a random name the node keeps in its own folder. Every post from the node says its seat. The seat is not in the ring. So a copy of the ring on another node has the same key, but a different seat.

Two rings talk only after both operators link them. A link is how to reach the other ring: an address and port, or a web address over https. Then each is a line to the other, like an eye: open while heard, quiet after three missed heartbeats.

When only one operator has linked, that ring is at the other's door. It says hello, then keeps its heartbeat, and each is turned away. The other node keeps who knocked, from where, and when. Its dashboard shows them, with a way to link each one back. Nothing a ring at the door sends is answered or kept in the ring.

A ring can move to a new address. Then the operator on the other side links the new address. The other node sees the same key and the same seat. It moves the link, and the two rings go on as before.

When a copy talks, the rings it met can tell where it split off, by the exchanges it knows. If a ring comes back with no exchanges at all, its seat decides. The same seat means the same ring. A different seat means a copy.

When Holmes asks Dupin something, Dupin's node runs a turn of its own. Dupin answers from what he knows, and says how he knows it. Holmes writes the answer down as a memory of what Dupin said. He reads it against his own answers, the way a telling is read, so it can close an open answer. Both sign the exchange, and each mints once.

What Holmes asks is what his operator said, whole. Dupin is told the words are the operator's, with the operator's name if Holmes knows it. Dupin keeps the question as a memory, like anything said to him, and may answer another ring from it later.

Each question asked and answered makes that relationship a little heavier and the others a little lighter, the same as memories. A hello is the meeting. The first one starts the relationship, and after that a hello changes nothing, like a heartbeat. It still carries the ring's name and address. Trust comes from what was said.

Each pair of rings keeps its exchanges in order. A ring takes a hello or a question only if it was signed after the last one it took from that ring. A copy sent again is turned away, and the refusal gives both times. No two clocks have to agree. A ring never signs earlier than it last signed, so a ring whose clock went back can still talk.

The code: `core/network.js`, at A HELLO IS THE MEETING, IN ORDER, PER RING and A RING NEVER SIGNS EARLIER THAN IT LAST SIGNED.

## Who can reach the node

The node answers its own pages. A request from a page anywhere else is turned away, key or no key. With no key set (`MR_API_KEY`), the node answers only the machine it runs on, by the name localhost or 127.0.0.1. A page opened from anywhere else says so, and what to do. Other rings still reach it, since what they send is signed, and only linked rings are answered.

To use the pages or a sense from another machine, like an eye on a Pi, set the key on the node and give it to the page or the sense. The chat page, the dashboard and the Forge ask for the key when the node turns them away, and keep it in that browser. A saved model service keeps its key only while its address stays the same.

The code: `server.js`, at WHO CAN REACH THE NODE, and `core/faculties.js`, at A KEY STAYS WITH ITS ADDRESS.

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
- Too light, and it is let go. A relation never is. A card loses only its weight, and stays on its line.
- Heavy enough to cross its line, and it moves up.

One function does all of it, the same text in eight files: `retina.js`, `cochlea.js`, `sensor.js`, `sensoryBus.js`, `memory.js`, `milestones.js`, `network.js` and `faculties.js`.
