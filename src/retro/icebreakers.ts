// Generic icebreaker questions for the setup shuffle. No team, product or company
// in any of them (D1): the facilitator types their own if they want one.

export const ICEBREAKERS: readonly string[] = [
  'What is one tool you could not work without this month?',
  'What small win from the last stretch are you quietly proud of?',
  'If the last stretch were a weather forecast, what would it be?',
  'What is a skill you picked up recently, at work or outside it?',
  'What is the best thing you ate this week?',
  'Which song would be the soundtrack of the last stretch?',
  'What is something that made you laugh recently?',
  'If you could automate one chore in your life, which would it be?',
  'What is a book, show or podcast you would recommend right now?',
  'What did you learn this month that surprised you?',
  'Which emoji sums up how you are arriving today?',
  'What is one thing you are looking forward to next week?',
  'If you could swap jobs with anyone for a day, who would it be?',
  'What is the most useful piece of advice you have been given?',
  'What is a habit you are trying to build?',
  'Where would you go if you had a free afternoon tomorrow?',
  'What is your favourite way to spend a slow morning?',
  'What is a hobby you would pick up if you had the time?',
  'What is one thing that went better than you expected lately?',
  'If the last stretch were a film genre, which would it be?',
  'What is the last thing you fixed, at work or at home?',
  'What is a small thing that makes your work day better?',
  'Which animal best matches your energy today, and why?',
  'What is a question you wish people asked you more often?',
  'What is something you changed your mind about recently?',
  'What would your ideal lunch break look like?',
  'What is the oldest thing you still use every day?',
  'If you could master one instrument overnight, which would it be?',
  'What is a place that feels like a reset button for you?',
  'What is one word for how the last stretch felt?',
  'What is a snack you would bring to a desert island?',
  'Who helped you out recently, and how?',
  'What is something you are curious about right now?',
  'What is the best thing about your workspace?',
  'If today had a theme tune, what would it be?',
  'What is a game you loved as a child?',
  'What would you name a boat if you had one?',
  'What is a tiny luxury you treated yourself to lately?',
  'What is a mistake you learned the most from?',
  'What is the most interesting thing you read this week?',
  'If you could add one hour to every day, how would you spend it?',
  'What is a tradition you enjoy, big or small?',
  'What is the first thing you do when you start your day?',
  'What is one thing you would tell yourself a month ago?',
];

/**
 * One question from the bank, never the one shown now, so every press of Shuffle
 * changes the field. `random` is uniform in [0, 1), injected so tests are deterministic.
 */
export function shuffleIcebreaker(current: string, random: () => number): string {
  const pool = ICEBREAKERS.filter((q) => q !== current.trim());
  return pool[Math.floor(random() * pool.length)] ?? ICEBREAKERS[0]!;
}
