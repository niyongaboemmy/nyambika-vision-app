# Try-on features that feel like magic

December 2026. For Nyambika's founders and product team. What to build on top of try-on so that people come back, tell friends, and buy.

## Summary

Seeing yourself in a piece before buying works, but it is not enough to keep people. Google closed its try-on app Doppl in April 2026 after a lukewarm reception, even though it could already animate looks and try on any screenshot. Seeing a garment on yourself once is a novelty. People come back for a reason, every day or every occasion.

The magic that lasts answers questions everyone has, with one input and no instructions:

- What do I wear today?
- What do I wear to the wedding?
- Will it fit, and how will it move?
- What do my friends think?
- Can a tailor make this for me?

Most of the engines for this already exist in Nyambika. What is missing is the moment that makes someone say "how did it do that?".

**The signature features people will talk about:** they come in wave 2 of the roadmap, once a graphics server exists. Wave 1 first makes the hidden engines visible.

1. **Snap anything, see it on you.** Point the camera at anyone's outfit, a shop window or a fabric at Kimironko market, and see yourself wearing it, with who sells it or which tailor can make it.
2. **Try-on on WhatsApp.** Send a photo of a garment to Nyambika's WhatsApp number; a picture of you wearing it comes back. It makes clothing, the hardest thing to sell on WhatsApp, the easiest.
3. **Fabric to outfit.** Photograph a piece of kitenge and see it made into three styles on you, each with a tailor's price.
4. **Everyone already dressed.** Open the shop and every garment is already on you, not on a model.
5. **Dress the family.** Matching outfits for a wedding or gusaba, each person on their own twin, one order to one tailor.
6. **Morning mirror.** A daily look from your own wardrobe, for the weather and the day's occasion, already on your twin.

## What we learned

| Finding | What it means for Nyambika | Source |
|---|---|---|
| Doppl (Google) offered photo try-on, animated looks, try-on from any screenshot and a shopping feed, and was shut down in April 2026 after a lukewarm reception | Try-on alone is a demo. It must be tied to a recurring need, friends and buying | Google blog; TechCrunch; unite.ai |
| Retailers and vendors report try-on lowering returns by about 10–40% and raising conversion; most of the evidence comes from vendors | A good reason for makers to join, not a promise to make in public | DRESSX; Shopify; Vogue Business via Morphed; ASOS |
| Most people who were asked worry about misuse of an uploaded photo; many prefer an avatar with a similar body | The designed twin (no photo needed) is a strength; keep "no photo needed" up front | PolyU study; Saks Global survey |
| 74% of people who know generative AI say it makes it harder to trust what they see online | Honest labels are part of the product: every picture says it is AI-made and carries content credentials | Deloitte Connected Consumer 2025 |
| In Kenya and across Africa, buyers discover clothes on Instagram or Facebook and buy in WhatsApp chats; clothing is singled out as the hardest thing to sell that way | Try-on that lives in WhatsApp solves a problem that many sellers in the region have | ITWeb Africa; PC Tech Magazine; Quartz |
| Research in 2025–26 shows video try-on from one photo, and several garments at once | "How it moves" and whole outfits are within reach; video already exists in Nyambika | Illinois (Dress&Dance); OmniVTON++; Vanast |
| Rwanda's couture grew with "Made in Rwanda"; weddings and gusaba are where many designers began; umushanana is still worn at weddings | Occasions and tailoring are the local heart of clothing, not just ready-to-wear | New Times; Google Arts & Culture; British Council |

## What every person needs from trying on

People don't want a try-on. They want to be sure, be ready, belong, and look like themselves. Everyone has these needs, whatever their age or budget:

| Need | The question in their head | Today's answer in Nyambika |
|---|---|---|
| Be sure | Will it suit me, fit me, in which colour and size? | Try-on, colours, size from the twin |
| Be ready | What do I wear to this wedding, to church, to work tomorrow? | Occasion assistant on the twin |
| Belong | What will my friends and family think? Will we match? | Polls to friends |
| Make it mine | Can it be longer, another colour, made to my size? | Change garments (morph), tailor requests |
| Save | Do I need something new, or does what I own work? | Wardrobe restyle for an event |
| Remember | What did I wear last time with these people? | Looks library |

## The rules for magic

1. **One input, a surprising and personal output.** A photo, a sentence or a tap, never a form.
2. **No waiting where people can see it.** Make the pictures before they are asked for (overnight, or while the person browses), so the result appears to be instant.
3. **Nothing to explain.** If a feature needs a tutorial, it isn't magic yet.
4. **The method stays hidden, the truth doesn't.** People never see pipelines, models or steps. Every picture is still marked as AI-made and carries content credentials (C2PA). Trust is what makes the magic safe to share, and labelling is expected by law in more and more places.
5. **Never change a real body to flatter it.** No slimming or beauty filters on a person's own photo. Only the designed twin follows sliders.
6. **Consent for anyone else.** Nobody is dressed on another person's twin without that person agreeing.

## The features

Each feature lists the magic moment, who it is for, what it is built on, and what is new to build.

Effort means what is new beyond what exists. **S** is days, **M** is weeks, **L** is a quarter or more. "GPU" marks features whose cost grows with picture making.

### A. The first 30 seconds

#### 1. Snap anything, see it on you

- **Magic moment:** at a wedding, a friend's dress catches your eye. You point your phone at it; five seconds later you see yourself in it, with "Umurage Wear has one like it, RWF 42,000" or "Three tailors can make it".
- **For:** everyone who has ever said "I want that".
- **Built on:** snap a photo → similar pieces (exists), try-on, tailor requests.
- **New:** find the garment in a crowded photo; and if nothing similar is for sale, try on a "made for you" version from the snapped garment itself, then send it to a tailor. The other person is never stored or shown; only the garment is kept.
- **Effort:** M · GPU.

#### 2. Try-on on WhatsApp

- **Magic moment:** send any garment photo, a seller's catalogue image or a screenshot to Nyambika's WhatsApp number. A picture of you wearing it comes back, with "Buy", "Ask a tailor" and "Ask friends" buttons.
- **For:** everyone who already shops in chats, and every seller there.
- **Built on:** try-on as a service for AI agents (exists), the twin, polls.
- **New:**
  - the WhatsApp channel, linked to the account by phone number;
  - a "See it on you" link that makers paste into their own WhatsApp catalogue.
- **Why it wins:** it removes the main reason clothing sells badly in chats ("will it suit me?") inside the app people already use. Every reply is a branded, shareable picture.
- **Effort:** M · GPU.

#### 3. Fabric to outfit

- **Magic moment:** you bought six metres of kitenge at the market. Photograph it. You see yourself in it as a wrap dress, a peplum top and skirt, and a shirt, each with a tailor's price and time.
- **For:** the many people who buy fabric first and go to a tailor after; tailors, who get specific, measured orders.
- **Built on:** recolour and pattern handling in morph, tailor services and quotes, measurements.
- **New:** put a photographed pattern onto garment shapes; a small set of local styles per gender.
- **Effort:** M–L · GPU.

#### 4. Everyone already dressed

- **Magic moment:** open the shop, and every picture is you, not a model. Change your twin's size and the whole shop changes with you.
- **For:** every signed-in person with a twin.
- **Built on:** the generation queue, looks saved per twin.
- **New:** make the top pieces for each new twin overnight or during quiet hours, and show the model until yours is ready.
- **Cost warning:** this is the most GPU-hungry feature. Start with the 12 pieces the person is most likely to want, and only once a graphics server exists.
- **Effort:** S–M · heavy GPU.

### B. Be sure before you pay

#### 5. Fit X-ray

- **Magic moment:** hold your finger on the try-on picture, and a soft glow shows where it will be snug (shoulders) or roomy (waist), with "M fits you; L if you like it loose".
- **For:** everyone who has returned something that didn't fit.
- **Built on:** measurements and fit preference on the twin, size charts and size fit.
- **New:** compare body and garment measurements zone by zone and draw the overlay.
- **Effort:** M · no GPU.

#### 6. See it move

- **Magic moment:** your twin turns and walks a few steps in the piece; a dress swings.
- **For:** dresses, skirts and ceremony wear, where movement decides.
- **Built on:** video try-on (exists, at a cost).
- **New:** a "walk" and a "turn" motion; make the clip only on request.
- **Effort:** S · GPU (video).

#### 7. Light test

- **Magic moment:** see the same look in daylight, in an evening garden and under a wedding hall's warm lights.
- **For:** anyone choosing colours for an event.
- **Built on:** try-on pictures.
- **New:** relighting of the finished picture.
- **Effort:** M · light GPU.

#### 8. Colours that light you up

- **Magic moment:** after a few try-ons, Nyambika knows which colours you keep and share, and quietly puts those first.
- **For:** everyone. It works from what you choose and share, never from judging your skin.
- **Built on:** colours per garment, the looks people keep.
- **New:** learn a preference per person from saves and shares.
- **Effort:** S · no GPU.

### C. Together

#### 9. Dress the family

- **Magic moment:** for a wedding, the bride's side chooses one kitenge. Each person invited sees it on their own twin, in their own cut, and the tailor gets one order with everyone's sizes.
- **For:**
  - families and friend groups, who often dress alike for ceremonies;
  - tailors, who get large, measured orders;
  - the diaspora, who can join from abroad.
- **Built on:** twins, polls, tailor orders, delivery across regions.
- **New:**
  - group invitations, each person consenting for their own twin;
  - one shared fabric across different cuts;
  - a group order.
- **Effort:** L · GPU.

#### 10. Ask friends, without the app

- **Magic moment:** two looks go to a WhatsApp group; friends vote with one tap in the browser and the result comes back live.
- **For:** everyone who asks "which one?".
- **Built on:** polls (exist).
- **New:** a lighter voting page for people who aren't signed in, and a WhatsApp-ready preview card.
- **Effort:** S · no GPU.

#### 11. Gift that fits

- **Magic moment:** a sister in Brussels sees the dress on her mother's twin in Kigali, with the size already right, and pays.
- **For:** gifts and the diaspora.
- **Built on:** twins, payments in several regions.
- **New:** "gift access", which the twin's owner grants and can withdraw, and which shows size and fit but never the body photo itself.
- **Effort:** M · GPU.

### D. Every day

#### 12. Morning mirror

- **Magic moment:** each morning, one notification with a picture of you in an outfit from your own wardrobe, chosen for today's weather and what is in your calendar. Swipe for another.
- **For:** everyone. This is the reason to open the app daily; Doppl did not have one.
- **Built on:** wardrobe, outfit rules, occasion tags, the twin.
- **New:** weather and an optional calendar; make the look before the person wakes.
- **Effort:** M · GPU (one picture a day per active person).

#### 13. Closet in a minute

- **Magic moment:** lay clothes on the bed, take one photo, and each piece appears in your wardrobe, cut out and labelled. Every new garment in the shop then says "goes with 5 things you own".
- **For:** everyone. It turns "should I buy this?" into "I can already wear it three ways".
- **Built on:** garment cut-outs, image embedding.
- **New:** finding several garments in one photo.
- **Effort:** M · light GPU.

#### 14. Design it before the tailor cuts

- **Magic moment:** drag a hem shorter, add sleeves, change the colour; your twin updates and the tailor's price moves with it. Send, and the tailor gets the exact picture and your measurements.
- **For:** everyone who uses a tailor, which in Rwanda is most people.
- **Built on:** morph for length, sleeves and colour (exists), measurements, tailor quotes.
- **New:** live price rules per tailor and a clear "what I asked for" sheet.
- **Effort:** S–M · light GPU.

### E. Memory and voice

#### 15. Look diary

- **Magic moment:** "You wore the green kitenge to the last family event; try the gold one." A private timeline of what was worn, when, and with whom.
- **For:** everyone with recurring events.
- **Built on:** looks library, wardrobe events.
- **New:** "I wore this" in one tap, and gentle reminders.
- **Effort:** S · no GPU.

#### 16. Ask in Kinyarwanda, by voice

- **Magic moment:** hold the button and say "Ndashaka ikintu cyo kwambara mu bukwe ku wa gatandatu" ("something to wear to a wedding on Saturday"). The answer is three looks on your twin, spoken back.
- **For:** everyone, including people who read little or prefer to speak.
- **Built on:** the occasion assistant with voice in Kinyarwanda, English and French (exists, but hidden until now).
- **New:**
  - a shortcut on the home screen;
  - for feature phones, an SMS link that opens the result.
- **Effort:** S · GPU per answer.

## Wave 1: built (18 December 2026)

All five features are in the app and were tested in a phone-sized browser (390 px) with a real account.

| Feature | Where people find it | What it does | Browser test |
|---|---|---|---|
| Ask friends without the app | Looks, once two looks are ready | A card opens a poll with the looks. The WhatsApp message carries a link; friends vote without an account and the owner sees the votes | Pass: share link, anonymous vote, owner sees it |
| Voice from the home screen | The microphone in the home search | Opens the occasion assistant already listening; tap to stop, check the words, send | Pass: opens listening, the words come back for review |
| Design before the tailor cuts | "Make it yours" on garment pages that makers allow to be changed | Opens the designer on the shopper's own look: colour, length, sleeves, a live price, then "Ask the maker to sew this" with their measurements | Pass: Knee to Maxi changes RWF 42,000 to 47,000 and renders the longer dress |
| Colours that light you up | A row of colour dots at the start of the try-on shelf; garment pages | Learns colour families from what people buy (5), share (4), save (3), send to polls (2 + votes) and try (1), fading over 45 days. Shows nothing until there is enough to go on. Tapping a dot narrows the shelf. Garment pages put the shopper's colour first and open in it | Pass: learned black and a neutral; the shelf went from 19 to 5; the garment page opened in Charcoal |
| Fit X-ray | Hold the try-on picture, or tap "Fit" | The body darkens and glows at chest, waist and hips: green fits, red snug, amber roomy, in cm. The glow sits on the body found in the picture. Also says "M fits you · L if you like it loose" | Pass on garment pages and on the try-on tab. M showed roomy 1 cm, S snug 1 cm at the hips, XL roomy 17 cm. A swipe still changes the look |

**How it works, briefly:**
- **Fit X-ray:**
  - The try-on quality check already finds the body's neck, chest, waist and hips; it now keeps them with the look.
  - Older looks are measured once on first use (`GET /looks/:id/body`, AI `/v1/person/landmarks`).
  - Sizes come from the existing measurement-to-size-chart comparison, so the X-ray and the "How it fits" sheet always agree.
- **Colours:**
  - Colours are read only from what people choose, never from skin.
  - The colour classifier is now shared by the app and the server (`@nyambika/contracts/colour`), with a "neutral" family for muted shades.
- **Designer:** a render takes about three minutes on the Mac, so the designer now waits up to five minutes. With a graphics server it takes seconds.

**Known limits:**
- **Fit X-ray needs measurements.** Without them, it offers to add them.
- **Slow integration tests.** Four API integration tests make real try-ons and time out on the Mac; they need the graphics server.

## Wave 2: built (18 December 2026)

All four features are in the app and were tested in a phone-sized browser with a real account. The test photos were catalogue pictures of fictional AI models, the real "Igitenge print" fabric photo, and a closet photo put together from catalogue garment pictures (it says so here because it is not a real bed).

| Feature | Where people find it | What it does | Browser test |
|---|---|---|---|
| Snap anything | "Bring your own" on the try-on tab: Snap | A photo of someone's outfit becomes cut-outs of the clothes only (never the person), put on the shopper's twin. Below: pieces for sale like it, and tailors who can sew it, with the look attached | Pass: belted shirt-dress on the twin in 109 s; top match the same dress (90%). Two-piece: the top in 97 s, the whole outfit offered |
| Try-on on WhatsApp | The Nyambika WhatsApp number; "See it on you" links for sellers | Send a photo, get "Got it", then the look with links: buy one like it, ask a tailor, open in the app. Sellers copy a `/t/<piece>` link in their Studio that opens the piece on the shopper's twin | Pass (development stand-in at `/dev/whatsapp`): look back in 86 s; "Buy one like it" opens the pieces for sale. The seller link redirects to the piece |
| Fabric to outfit | "Bring your own": Fabric | A fabric photo is draped on local styles for the shopper's gender (women: A-line dress, top and skirt, tee), each put on the twin, each with tailors, prices and lead times | Pass: the A-line dress and the tee in the real fabric (about 90 s each); "Top and skirt" held back by the quality check, with Try again |
| Closet in a minute | "Bring your own": Closet; Your closet | One photo of clothes laid apart becomes separate pieces with their colour; one tap fixes the kind. Garment pages then say "Goes with N things you own" | Pass: 4 of 4 pieces found in 10 s; kind fixed to Shirt; a khaki skirt page said "Goes with 2 things you own" |

**How it works, briefly:**
- **Finding the clothes:**
  - The subject is cut out with the existing background model.
  - The person's skin is found from the face colour and removed.
  - The body landmarks say what each piece is (a dress reaches past the hips; a skirt starts at the waist).
  - A top and a skirt are split only when their colours differ as wholes: a belt is not a waistline, and shade is not a new colour.
  - Where hands cover a skirt, its edge is carried across and filled with the cloth beside it, never with skin.
- **Pieces for sale like it:** ranked on the picture (60%), the same kind of garment (25%) and a close colour (15%).
- **Fabric:** the fabric is repeated without seams over each style's shape, with that style's folds and shading.
- **WhatsApp:**
  - Built for Meta's WhatsApp Cloud API: webhook, signature check, photo download, replies through the existing message outbox.
  - Messages from unknown numbers get a join link; numbers without a twin get a link to make one.

**Known limits:**
- **Skirts cut from photos often fail.** The try-on model often misreads them, and the quality check holds those back. A snapped two-piece therefore opens on the top. "Top and skirt" from fabric can be held back the same way.
- **Skin-coloured clothes.** Parts of a garment close to the wearer's own skin colour can be lost (a dusty pink dress lost one side).
- **Two-tone dresses** are read as a top and a skirt; "The whole outfit" covers them.
- **Closet photos** need the clothes apart: pieces that touch become one.
- **Ask friends** works for catalogue looks only, not for snapped pieces yet.
- **WhatsApp go-live needs:**
  - a Meta Business account;
  - the `WHATSAPP_TOKEN`, `WHATSAPP_APP_SECRET` and `WHATSAPP_VERIFY_TOKEN` settings;
  - the outbox's WhatsApp sender switched to the Cloud API;
  - the look picture uploaded to WhatsApp, not sent as a link that expires after 5 minutes.

## Wave 3: built (18 December 2026)

All five features are in the app and were tested in a phone-sized browser with real accounts. The people on the twins are fictional AI adults: the test account's twin and synthetic persona 2. The closet pieces come from the Wave 2 closet photo, which was put together from catalogue garment pictures.

| Feature | Where people find it | What it does | Browser test |
|---|---|---|---|
| Morning mirror | A card at the top of the home screen; `/morning` | Each morning, one outfit from what they own, chosen for the day's weather in their town and any plan in their wardrobe calendar, put on their twin before their hour. "Another" makes the next best one. One notification | Pass: Musanze, 23° with showers. A skirt and top in 6 min, then a dress in 93 s. One push at 06:04: "Good morning. 23° · showers. Today: your skirt and top." |
| See it move | "Move" on the try-on picture (garment page, MyTwin, morning) | The picture itself sways in the browser: the hips shift and a dress or skirt swings a beat behind. The head and feet stay still. Labelled "Motion · AI". It steps aside while Fit X-ray is open | Pass on the morning look and a dress page, 360 px included. No new picture is made and no server is needed |
| Everyone already dressed | The shop and home cards show "You"; the switch is on the morning page | Shop cards for pieces already made on their twin show them wearing it. With "The shop on you" switched on, the likeliest untried pieces are made overnight (01:00 to 05:00), at most 6 a night, within their daily allowance | Pass: 2 cards showed "You" at first. Switching it on queued 6 pieces: 4 came out, 2 were held back by the quality check, and 5 cards then showed "You" |
| Gift that fits | Trust centre: "Gift that fits"; the person gets a `/g/` link | The owner makes a link for one person. That person sees pieces cut for the owner, each on the owner's twin, plus "Size M fits Aline", and adds the piece to their bag as a gift. They never see the photo, measurements or other looks. The owner can take the link back at any time | Pass: the look in 109 s. The bag line says "Gift for Aline". A third person was refused, and the link stopped working once taken back |
| Dress the family | On a fabric's page: "Dress the family in this fabric"; members get an `/f/` link | One fabric, and each member sees it on their own twin in their own style. Each says whether the group sees their look and whether their size goes in the order. The host sends one order to one tailor with everyone's style and size | Pass: the host made "Umuganura", a second person joined with her size shared, and her look started on joining (it arrived after 6 shop pictures ahead of it in the queue). The host saw her style, size S and look, and sent one order to a tailor |

**How it works, briefly:**
- **Morning:**
  - The outfits come from the owned pieces: each dress alone, and each top with each skirt whose colours go together.
  - They are scored for the weather: rain favours dark colours, heat favours light ones, and cold favours covered arms. Pieces worn in the last 3 days count down.
  - The reason shown is true of that outfit: a bright dress on a rainy day gets "take an umbrella", not "darker colours".
  - Only the town's coordinates go to the weather service (Open-Meteo), never the person.
  - If the quality check holds a piece back, the next outfit without it is made at once, and that piece is left out for a month.
- **Layers:** a dress goes on first, then the skirt, then the top, each through the same try-on and quality check as every look.
- **Gift:**
  - The link binds to the first person who opens it.
  - The giver's allowance pays for the looks.
  - The owner sees only that a gift is coming, never what it is.
- **Family:**
  - Each member's styles are cut from the host's fabric for their own gender.
  - The host's group page shows another member's size only if that member allows it.
  - The order goes to the tailor through the custom-order flow from Wave 1.

**Known limits:**
- **See it move is not video.** It moves the still picture; the twin does not turn or walk. Real motion needs a video model on a GPU server.
- **Closet pieces cut from photos** often fail the quality check. One shirt was held back, and the outfit without it was made instead.
- **One try-on queue on this Mac.** Overnight shop pictures, gifts and family looks wait for each other: a gift look took 210 s behind 6 shop pictures.
- **Notifications** are push messages through the existing outbox. Weather is by town, not by street.
- **Gift in the bag:** the same piece in the same size merges with a line already in the bag, so it is better added on its own.

## Wave 4: built (18 December 2026)

These are the last two features from the list. Both were tested in a phone-sized browser on the test account, whose twin is a fictional AI adult. Neither needs a GPU.

| Feature | Where people find it | What it does | Browser test |
|---|---|---|---|
| Light test | "Light" on the try-on picture (garment page, MyTwin, morning, closet pieces, gift page) | The same picture under three lights: Day, Garden (evening sun from one side, the edges falling dark) and Hall (warm tungsten, a soft spot on the person, the room dim). Made in the browser in a moment; no new picture | Pass on the morning look and a garment page, 360 px included. Faces keep their own tone in every scene. Move and Fit X-ray step aside while it is open, and come back after |
| Look diary | "I wore this" on the morning look, a closet piece, a try-on in My looks, and an event outfit on the day; `/diary`; rows on the morning page and in the Trust centre | One tap puts it in a private timeline by month; tap again to take it back. Each day can carry what kind of day it was and with whom. Before an event of a kind already in the diary, one line on the event page and in the diary: "Last family event (August) you wore the pink dress. Try the blue shirt?" One push the day before | Pass: a morning look, a closet piece and a try-on marked; past days added; filtering, editing and removing work. The hint showed for "Family lunch" on the diary and the event page |

**How it works, briefly:**
- **Light test:**
  - Blend modes on a canvas: a colour balance, light from a direction and a darker room.
  - To brighten, the picture is laid over itself, never a flat colour, so dark skin is never fogged grey. The first try did fog faces in Day and Hall; it was redone and eye-checked.
  - It uses the body found in the picture to place the light, when the picture has one.
- **Diary:**
  - Entries are stored by Kigali day. A day is filled in from the wardrobe event that day, if there is one.
  - The suggestion comes from what they own: never the piece worn last time, nothing worn in the last 90 days, the same kind of piece first (a dress for a dress), then the colour least like last time.
  - The push before an event is sent once per event. Only the person ever sees their diary.

**Known limits:**
- **Light test is a preview of light, not a new picture.** It cannot add real shadows from a garden's trees or the shine of satin under spotlights; that needs relighting on a GPU.
- **The diary records what was tapped.** A diary started today has no "last time" yet: hints appear after the first marked event of each kind.
- **The suggestion is one piece**, not a whole outfit.

## Have it sewn: built (18 December 2026)

Someone has a garment they want made: a photo of it on its own, or worn by someone. They see it on themselves, the measurements to sew it are worked out, and it goes to a tailor as a private link. A tailor on Nyambika is told on WhatsApp; any other tailor gets the link from them. It is a request only: no order and no payment, which come later.

| Where people find it | What happens | Browser test |
|---|---|---|
| MyTwin: "Have it sewn" under "Bring your own"; `/sew`; and on every snapped garment's page | One photo. The garment is cut out and put on their twin. The sheet lists the measurements: bust, waist, hips and shoulders from their measurements (or their twin's size, ±3 cm) with room for that kind of garment; sleeve and length read from the try-on picture. Every number can be corrected. They choose any tailor (a name, then WhatsApp or a link) or one on Nyambika, and whether the tailor sees the picture of them wearing it and their phone number | Pass, on the account of a fictional AI adult: a garment-only photo of a lace dress was put on her in 114 s. "Sleeveless" and 75 cm shoulder to hem were read from the try-on, matching the picture. The tailor opened the link signed out on a 360 px phone and saw the garment, the look, size S, the corrected bust (90 cm), the note and WhatsApp/call buttons. The sender saw "Opened". A Nyambika tailor was told on WhatsApp. After it was taken back, the link stopped working |

**How the lengths are read:** the try-on keeps the person and their pose, so the garment is what changed from the twin's own picture. The garment's own colours are counted too, and skin is left out. The hem is where that stops across the body. A sleeve runs down from the shoulder without a break. The positions are turned into centimetres with the person's height.

**Also fixed on the way:** a dress photographed flat, with straps and a full skirt, used to be read as a skirt. Across the catalogue, 94 of 102 dresses now read as dresses (89 before), and all 50 skirts still read as skirts.

**Known limits:**
- **Lengths are read, not measured.** They are good to a few centimetres when the try-on is clear. The tailor page asks the tailor to check before cutting.
- **Body numbers** come from the person's saved measurements. If they have none, the numbers come from their twin's size, so they are ±3 cm.
- **One garment per request.** A top and skirt in one photo are sent one at a time.

## Try-on studio: built (21 December 2026)

Try-on as a service of its own, not a step on the way to buying. Someone picks who wears it (MyTwin, or a photo of a person) and what to try (a garment photo, a piece of their closet, or a piece from the shop), and gets the look. Nothing has to be for sale.

| Where people find it | What happens | Browser test |
|---|---|---|
| MyTwin: "Try-on" under "Bring your own"; `/tryon` | **Phone:** one step at a time: who, what, the look. **Large screen:** one workspace with who and what on the left, the look on the right and "My try-ons" below. The look has Before, Light, Save, Share (a private link), Download (with the logo), "Have it sewn" for a brought garment on MyTwin, and Buy for a shop piece. "My try-ons" lists everything made here, filtered by MyTwin or photo | Pass, on the account of a fictional AI adult. A garment-only photo of a lace dress was put on a photo of another fictional AI adult in about 2 minutes. A shop tee was put on MyTwin. Before, Light, Save, Download and the shared link (opened signed out on a 360 px phone, then taken back) all worked |

**What it reuses:** garments are read by "Snap anything"; a person photo is cut out, stood in the studio and checked exactly as a twin's is; pictures are made on the same queue, by the same try-on and quality guard, under the same daily cap; downloads and shared links carry the same logo strip.

**What is new:** try-on on a photo of a person. Until now every look was made on the twin.

**Rules:**
- **Consent.** A person photo is used only after "It's me, or I have their OK" is ticked.
- **Photos are not kept by default.** The photo is encrypted like a twin and removed as soon as its try-on is done. "Keep for next time" keeps one photo, privately, until it is removed.
- **Gender.** On MyTwin a garment must suit what the person wears, as everywhere else. A photo may be of anyone, so nothing is assumed there.
- **Makers' choices hold.** A shop piece with try-on turned off is not offered; one kept private cannot be shared.
- **No repeats.** The same garment on the same person is handed back, not made again.
- **Deletion.** Studio try-ons and person photos go with "delete my looks" and "delete my account"; those made on the twin also go with the twin.

**Known limits:**
- **Before** is not available later for a photo that was not kept, because the photo is gone.
- **Have it sewn** is offered only for looks on MyTwin, since measurements come from the person's own profile.
- **Shop looks made on a garment's page** stay in Looks; "My try-ons" lists what was made in the studio.

## Priorities

Scores are 1–5:

- **Reach:** how many people need it.
- **Wow:** how surprising it feels.
- **Ready:** how much already exists.
- **Cost:** 5 means cheap to run.

| # | Feature | Reach | Wow | Ready | Cost | Total |
|---|---|---|---|---|---|---|
| 1 | Snap anything, see it on you | 5 | 5 | 4 | 3 | 17 |
| 2 | Try-on on WhatsApp | 5 | 5 | 3 | 3 | 16 |
| 16 | Ask in Kinyarwanda, by voice | 5 | 4 | 5 | 3 | 17 |
| 14 | Design it before the tailor cuts | 4 | 4 | 5 | 4 | 17 |
| 10 | Ask friends, without the app | 5 | 3 | 5 | 5 | 18 |
| 3 | Fabric to outfit | 4 | 5 | 3 | 3 | 15 |
| 5 | Fit X-ray | 5 | 4 | 3 | 5 | 17 |
| 12 | Morning mirror | 5 | 4 | 3 | 2 | 14 |
| 13 | Closet in a minute | 4 | 4 | 3 | 4 | 15 |
| 9 | Dress the family | 4 | 5 | 2 | 2 | 13 |
| 6 | See it move | 4 | 5 | 4 | 1 | 14 |
| 4 | Everyone already dressed | 5 | 5 | 3 | 1 | 14 |
| 11 | Gift that fits | 3 | 4 | 2 | 3 | 12 |
| 8 | Colours that light you up | 5 | 3 | 4 | 5 | 17 |
| 15 | Look diary | 4 | 2 | 4 | 5 | 15 |
| 7 | Light test | 3 | 4 | 2 | 4 | 13 |

## Roadmap

| Wave | When | Build | Why first |
|---|---|---|---|
| 1. Make what exists visible | Next 4–6 weeks | Ask friends without the app · Voice in Kinyarwanda on the home screen · Design before the tailor · Colours that light you up · Fit X-ray | Mostly built already; cheap to run; works on the current Mac |
| 2. The signature magic | Next quarter, with a graphics server | Snap anything · Try-on on WhatsApp · Fabric to outfit · Closet in a minute | The features people will talk about; each one is the "how did it do that?" moment |
| 3. Habits and groups | After that | Morning mirror · Dress the family · See it move · Everyone already dressed · Gift that fits | Bring people back every day and every ceremony; they need steady GPU capacity |
| 4. Small finishing touches | With wave 3 | Light test · Look diary | Cheap and quick; no GPU; make the other waves more useful for events |

## How to know it works

| Question | Measure | Target to aim for |
|---|---|---|
| Do new people feel the magic? | Time from opening the app to seeing themselves dressed | Under 2 minutes |
| Do they come back? | People who make a look in a week, 4 weeks after joining | 1 in 3 |
| Do they bring others? | Shared looks and polls per active person per month, and sign-ups from them | 2 shares, 1 in 10 shares brings a sign-up |
| Does it sell? | Purchases or tailor orders after a try-on | Measured by feature, compared with browsing without trying on |
| Does it fit? | Returns and alterations after a try-on | Lower than without; track by garment kind |
| Is it trusted? | People who keep their twin after 30 days; privacy complaints | Most keep it; complaints close to zero |

## Risks and guardrails

| Risk | Guardrail |
|---|---|
| Picture making costs grow faster than revenue | Make pictures on request first, before anyone asks only for the top pieces; a daily budget per person; makers pay for featured try-ons once there are sales to show |
| One Mac cannot serve many people; slow results kill the magic | Waves 2 and 3 wait for a graphics server; until then, only features that are cheap to run |
| A snapped photo includes a stranger | Keep only the garment; never store or show the other person |
| Body image harm | No slimming or beauty filters on a person's photo; the designed twin is honest about size; no comments on bodies |
| Dressing someone else | Only with their consent, which they can withdraw; never on photos of children |
| Loss of trust in AI images | Every picture labelled as AI-made, with content credentials; "AI model" and "on your twin" always visible |
| Copying a seller's design | The "made for you" option from a snapped photo sends a request to a tailor with the picture as a reference; makers can opt out of being matched |

## Sources

- [Google: Try on looks and discover your style with Doppl](https://blog.google/technology/google-labs/doppl/)
- [Google: Doppl discovery feed (Dec 2025)](https://blog.google/technology/google-labs/discover-new-outfits-try-them-on-and-shop-from-doppls-new-discovery-feed/)
- [Google support: download items before Doppl shuts down](https://support.google.com/labs/answer/16537062?hl=en)
- [TechCrunch: Google launches Doppl](https://techcrunch.com/2025/06/26/google-launches-doppl-a-new-app-that-lets-you-visualize-how-an-outfit-might-look-on-you)
- [TechCrunch: Google's try-on works with a selfie](https://techcrunch.com/2025/12/11/googles-ai-try-on-feature-for-clothes-now-works-with-just-a-selfie/)
- [unite.ai: Doppl closure and video try-on research](https://www.unite.ai/?p=409023)
- [DRESSX: AI Virtual Try-On Report 2026](https://dressx.com/b2b/vto-report)
- [Shopify: Virtual fitting rooms](https://www.shopify.com/za/retail/virtual-fitting-rooms)
- [Morphed: Virtual try-on statistics](https://morphed.app/stats/virtual-try-on-statistics)
- [Fynd: Virtual try-on guide (Aug 2026)](https://www.fynd.com/blog/virtual-try-on-technology-for-ecommerce-a-retailer-s-guide)
- [PYMNTS: Retailers bet on AI fitting rooms](https://www.pymnts.com/?p=3628666)
- [PolyU: Avatar personalisation vs privacy in virtual try-on](https://research.polyu.edu.hk/en/publications/avatar-personalisation-vs-privacy-in-a-virtual-try-on-app-for-app/)
- [Retail Dive: Saks Global survey on AI and personal data](https://www.retaildive.com/news/luxury-embrace-ai-wary-sharing-personal-information-saks/741754)
- [Deloitte: Connected Consumer survey 2025](https://www.deloitte.com/us/en/about/press-room/connectivity-mobile-trends-survey.html)
- [ScienceDaily: Privacy concerns in virtual apparel try-on](https://www.sciencedaily.com/releases/2023/06/230629193315.htm)
- [ITWeb Africa: WhatsApp in Kenya's online shopping](https://itweb.africa/article/the-rise-of-whatsapp-in-kenyas-online-shopping-scene/mYZRXM9gprxvOgA8)
- [PC Tech Magazine: Why clothing is the hardest thing to sell over WhatsApp in Africa (Jul 2026)](https://pctechmag.com/2026/07/why-clothing-is-the-hardest-thing-to-sell-over-whatsapp-in-africa/)
- [Quartz: Instagram and WhatsApp are African fashion's retail window](https://qz.com/africa/1333147/instagram-whatsapp-are-african-fashions-global-retail-window)
- [Illinois: New AI model expands virtual try-on (Dress&Dance)](https://siebelschool.illinois.edu/news/ai-virtual-try-on)
- [arXiv: OmniVTON++, multi-garment try-on](https://arxiv.org/pdf/2602.14552)
- [Elle via AOL: Alta closet app](https://www.aol.com/lifestyle/jenny-wang-alta-app-finally-130000215.html)
- [Good On You: Wardrobe organising apps](https://goodonyou.eco/wardrobe-organising-apps/)
- [The New Times: Evolution of Rwandan couture](https://www.newtimes.co.rw/article/974/lifestyle/society/from-wearing-skins-to-dressing-the-world-evolution-of-rwandan-couture)
- [Quartz: Made in Rwanda boosts Kigali's fashion sector](https://qz.com/africa/1624510/the-made-in-rwanda-policy-is-boosting-kigalis-fashion-sector)
- [Google Arts & Culture: The evolution of fashion in Rwanda](https://artsandculture.google.com/story/0AXhd6Bj8G1ZHQ)
- [British Council: HEVA Rwanda scoping trip](https://www.britishcouncil.org/sites/default/files/heva_rwanda_scoping_trip_2017_28th_july_2017_edit.pdf)
