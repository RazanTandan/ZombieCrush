// Battlefield: a gun on every car against a huge horde. It is being built step by step: until its own rules are here, it uses the ones of Normal.
import type { ModeInfo } from "./list";
import normal from "./normal";

export default {
  id: "battlefield",
  name: "Battlefield",
  text: "Not finished yet: for now it plays like Normal.",
  zombies: normal.zombies,
} satisfies ModeInfo;
