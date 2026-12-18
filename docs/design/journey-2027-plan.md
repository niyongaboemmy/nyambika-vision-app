# New-user journey, 2027 pass: plan

December 2026. For the people building and reviewing Nyambika. Follows [redesign-plan.md](redesign-plan.md).

## What a new user meets today

Walked on a 390 px phone and a 1440 px desktop, signed out and then with a new account.

| Step | Works | Gets in the way |
|---|---|---|
| Home | A person is dressed in front of you; search; kinds; new pieces | "How it works" is a static sum of three pictures; nothing says what else trying on is for; maker cards show empty grey tiles |
| Try on tab, no twin | Clear first step | Only "Start with a photo": the way to design a twin without a photo is on another page |
| Try on tab, with twin | Twin, garment picker, Surprise me | Only one reason to try on: pick a garment |
| Occasion assistant (`/muse`) | "What's the occasion?" by voice, text or a photo of fabric, then looks on your twin | Nothing in the navigation leads to it |
| Looks, empty | One button | Nothing shows what a look library can do |
| `/looks/try` with no garment | Doesn't spin forever | Dead end: old "Maker Space" text, no navigation bar |

## Why people try clothes on

Buying is one reason among several. Each reason below already has its engine in the product. The work is to put each one a single tap from where people are.

| Job | What the user wants | Engine that exists |
|---|---|---|
| **Before you buy** | Will it suit me, which colour, which size | Try-on, colour swap, size from twin |
| **For an occasion** | What do I wear to a wedding, gusaba, church, work, graduation, a party | Occasion assistant: intent → looks on your twin |
| **Ask friends** | Help me choose between two | Polls to your circle |
| **Have it made** | Try a style before a tailor makes it | Made to order and tailor requests |
| **Match a fabric** | I have this fabric or saw this outfit | Snap a photo → similar pieces |

## Rules

1. One main action per screen; reasons are photo tiles or chips, not paragraphs.
2. Motion shows a change: a person being dressed, a before/after, votes coming in. All of it stops for reduced motion.
3. Every person shown is a fictional AI adult or the user's own twin. Nobody real is reshaped.
4. 360 px to desktop, light and dark, English, French and Kinyarwanda.

## Phases

| # | Phase | Done when |
|---|---|---|
| 1 | **Home.** Replace the static sum with "Why try on": a before/after you can drag, occasion chips, a friends' vote that fills in, and "Have it made". Press and hold the hero to see the person before. Fix empty maker tiles | Each reason is one tap from home, and the hero responds to touch |
| 2 | **Try-on hub.** No twin: choose your photo or design one, shown with real faces. With a twin: occasion chips under the garment picker start looks on your twin | A new user reaches a dressed twin without leaving the tab |
| 3 | **Connections.** `/muse?q=` starts a question; empty Looks offers occasions; `/looks/try` with no garment goes to the hub | No dead ends |
| 4 | **Test.** New-user journey in the browser on phone and desktop, reduced motion, keyboard, no sideways scroll at 360 px; web and API tests | Report with what passed and what did not |

## Result (18 December 2026)

| Phase | Shipped | Checked in the browser |
|---|---|---|
| 1 Home | "More than buying": before/after drag, occasion chips, friends' vote, have it made; hold the hero to see before | Hold and release, drag and arrow keys, Wedding chip asks the assistant, reduced motion stands still, 360/390/1440 px, dark |
| 2 Try-on hub | No twin: "Use my photo" or "Design one" with a real person; with a twin: "Try on for" occasions | Design one opens the designer after choosing who; after creating, back on the tab; Church gives looks on the twin |
| 3 Connections | `/muse?q=`; empty Looks shows three real looks and occasions; `/looks/try` without a garment goes to the hub | All three |
| 4 Test | Web tests 32/32, type-check clean, full shopper crawl passes | — |

Left as is: the try-on tab keeps no bottom bar, because a hold-to-buy bar takes that space while a look is on.
Empty maker tiles in full-page screenshots were pictures not yet scrolled to, not missing pictures.
