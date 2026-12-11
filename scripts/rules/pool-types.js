export const SR2_POOL_NAMES = {
  combat: "Combat Pool",
  spell: "Magic Pool",
  hacking: "Hacking Pool",
  control: "Control Pool",
  task: "Task Pool",
  astral: "Astral Combat Pool",
  karma: "Karma Pool",
};
export const SR2_ALL_POOL_KEYS = Object.keys(SR2_POOL_NAMES);
export const SR2_ACTION_POOL_KEYS = SR2_ALL_POOL_KEYS.filter((key) => key !== "karma");
