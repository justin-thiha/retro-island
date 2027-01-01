# Player guide

This guide covers joining a retro, getting around, and who can see what you write. You need a link from your facilitator and a browser on a computer. There is no account, and installing the app is optional.

## Join the retro

1. Open the link your facilitator sent.
2. Enter your name. The app suggests initials from it, and you can change them to any two or three letters or digits.
3. Pick a colour. Colours that someone else has taken are faded.
4. Choose your [graphics](#choose-your-graphics), or leave the setting as it is.
5. Select **Join**.

![The join screen, with a name, initials, a row of colours and the graphics setting](images/player-join.jpg)

Everyone sees your name over your character. Your initials go on your cards only if the facilitator reveals who wrote them.

If you refresh the page or close it by accident, open the link again in the same browser. You come back as the same player with your cards. Join from one tab at a time, because a second tab takes over from the first.

## Install the app, if you want to

You can add Retro Island to your home screen or desktop. It then opens in its own window, like any other app. It is the same game, so you can skip this.

- **Chrome or Edge.** Select **Install** on the join screen. If you don't see it, look for the install option in the browser's menu.
- **Safari on an iPhone or iPad.** Tap **Share**, then **Add to Home Screen**.

The join screen suggests this until you install the app or dismiss the hint.

After your first visit, the game opens quickly because your browser keeps its files. A retro still needs a connection. Without one you see "You are offline", and the page carries on by itself when the network returns.

If a new version comes out, the join screen says "A new version is ready". Select **Reload** to get it. The game never changes version while you are in a retro, unless a message there asks you to reload and you do.

## Use the island or the board

The retro has two views that show the same thing. On the **island** you walk a character from stop to stop. On the **board** you do everything on a flat page.

Press **Tab** to open the board, and **Esc** to go back to the island. You can do the whole retro from the board, so use whichever suits you. The board works with a keyboard alone.

![The board in the gather phase, with three columns to write cards in](images/player-board.jpg)

The strip along the top shows which of the six phases the retro is on, with a seventh step for when it has finished, and the line under it says what to do now. The facilitator moves everyone from one phase to the next.

To follow along without steering, select **Follow the facilitator** on the board. Your camera trails the facilitator and your board opens at their stop. Walk or press **Esc** to stop following.

## Controls

Select the island once to take the mouse, and press **Esc** to get it back. Press **?** at any time to see these controls in the app.

This table is a copy of the list in [`src/app/controls.ts`](../src/app/controls.ts), which the app's own help uses. If they differ, trust the app.

### Moving

| Control | What it does |
|---|---|
| **Click** | take the mouse, so you can move and look around |
| **WASD or arrows** | walk |
| **Shift** | run |
| **Space** | jump |
| **Esc** | let go of the mouse, close the board or this help, or stop following |

### Looking

| Control | What it does |
|---|---|
| **Mouse** | look around |
| **V** | switch between first and third person |
| **Wheel** | zoom the camera in third person |
| **Follow button** | let your camera trail the facilitator, from the board or, with the mouse free, the facilitator's name tag |
| **?** | open or close this help |

### The retro

| Control | What it does |
|---|---|
| **Tab** | open board mode, the whole retro as a flat page |
| **E** | open the board at the stop you stand on, or drop a pebble on the theme you aim at while voting is open |
| **Q** | take back a pebble from the theme you aim at while voting is open |
| **Enter** | add the card or plant the action you are writing (Shift and Enter starts a new line in a card) |
| **1 to 5** | at an action flag on the summit, say how sure you are of it |
| **Stand on a stone** | on the summit, rate the retro from 1 to 5 |
| **Raise hand button** \* | join the speaking queue, on the board while a topic is discussed |
| **R** \* | hold it on the island, move the mouse to a reaction and let go, or press its number, to show it over your head |
| **React button** \* | on the board, add a reaction to the running topic or the card on the crystal, without your name |

### Clustering on the board

| Control | What it does |
|---|---|
| **Enter on a card** | pick it up (Esc puts it down) |
| **1 to 9** | put the card you hold in that theme |
| **N** | give the card you hold a theme of its own |
| **B** | put the card you hold back on the beach, in no theme |

### Toys

| Control | What it does |
|---|---|
| **G** \* | grab a card, the beach ball, a paper plane or a teammate you aim at, or put down what you carry |
| **G at the crystal** \* | put the card you carry on the crystal |
| **Click** \* | throw what you carry |
| **Space ×5** \* | wriggle free when a teammate carries you |

Rows marked with an asterisk need an extra that the facilitator can turn on or off. The app's help lists them only while they work.

## Choose your graphics

Set **Graphics** on the join screen, or later from the board: select **⚙**, then change **Graphics**.

![The settings panel on the board, with graphics, field of view, mouse sensitivity, sound and reduce motion](images/player-settings.jpg)

| Choice | Pick it when |
|---|---|
| **Auto** | You aren't sure. The game lowers the detail if your computer struggles, and offers the board if that isn't enough. |
| **High** | Your computer has a good graphics card and you want the full picture. |
| **Low, for a slower computer** | The island stutters on Auto. It draws less detail, but it is still a 3D world and a slow laptop may still struggle. |
| **Board only, no 3D island** | The island won't run, you are on a slow connection, or you prefer a flat page. On the game's own site, the 3D world isn't downloaded at all. |

On a phone, **Auto** opens the board without the 3D island. To see the island, select **Open the island** on the board. The game remembers that for your next visit.

On the island by touch:

- Push the joystick at the bottom left to walk, and push it to its edge to run.
- Drag anywhere else to look around.
- Tap the arrow to jump and the camera to switch view. In third person, pinch to zoom.
- When you reach a stop, its name appears at the right. Once the retro gets there it turns into a button: tap it to open the board. While voting is open the button drops a pebble on the theme you look at, and the pebble button beside jump takes one back.
- Tap the hand to pick up what you look at, while the facilitator has that extra on.
- Tap **?** for every control.

To show a reaction over your head on the island you need a keyboard. By touch, use **React** on the board.

If the island runs slowly on your phone with **Auto**, the game takes you back to the board and says so. You can open the island again.

Everything you do in a retro works by touch on the board. To group cards, tap a card, then tap the theme it belongs to.

The same panel has these settings, which apply only to you:

- **First-person field of view**, **Third-person field of view** and **Mouse sensitivity** change how looking around feels.
- **Sound** turns the game's short sounds on or off.
- **Reduce motion** stills the animations. If your system already asks for reduced motion, it is ticked for you and stays on.

## Who sees what

These are the app's own words. You can read them during a retro by pressing **?**, which also tells you whether authors have been revealed. This copy comes from [`src/app/anonymity.ts`](../src/app/anonymity.ts).

![The help panel, with the controls on the left and who sees what on the right](images/player-help.jpg)

- **What you write.** Only you can read your card until the facilitator reveals the cards. Not even the facilitator can read it before that. A reveal turns over every waiting card at once, in shuffled order. It takes at least 3 cards from at least 2 people, unless the facilitator chooses to reveal fewer.
- **While you write.** Everyone else sees only how many cards wait in each column. That count updates every 30 seconds and at each reveal, never as you add a card.
- **Who wrote it.** Nobody is shown who wrote a card, the facilitator included, unless the facilitator uses Reveal authors. That cannot be undone. From then on everyone sees the writer's initials and colour on every revealed card, including cards revealed later.
- **Ask to clarify.** The request goes only to the person who wrote the card, if they are still here, and does not say who asked.
- **Moods, health check, confidence and rating.** Only you see your own answers. While one is open, others see only how many people have answered. Once it closes, everyone sees the totals, but only where 3 or more people answered.
- **Pebbles.** Only you see where you put your pebbles. While voting is open, others see only how many people have used all of theirs. Once it closes, everyone sees the total on each theme, however few people voted.
- **Reactions on the board.** A reaction to a topic or a card on the board shows only as a total. The total updates every few seconds, never as you react. Nobody is shown who reacted.
- **What does carry your name.** Raised hands and the owners of actions are shown to everyone, and a reaction you make on the island shows over your head. People can also see where your character stands, but not what you answer there.

The room server enforces these rules, so other people's browsers never receive what they aren't allowed to see. Whoever runs the server is a different matter: [data handling](data-handling.md) says what they could read.

If something isn't working, see [troubleshooting](troubleshooting.md).
