// Small version label in the bottom corner of every page, e.g. "BotV 0.1.0".
// The number comes from package.json "version"; see "Version numbers" in CLAUDE.md for when to bump it.
// It ignores taps and clicks so it never blocks anything underneath, and sits below pop-up panels.
// On phones it gets a small backing so it stays readable where it sits over page content.
// On pages with the dice roller it is lifted above the closed dice tab (DiceRollPanel sets --dice-bar-h).
export default function AppVersion() {
  return (
    <div
      aria-label="App version"
      className="pointer-events-none select-none fixed left-2 z-10 text-[10px] leading-none text-muted-foreground/60 max-sm:rounded max-sm:bg-background/85 max-sm:px-1 max-sm:py-0.5"
      style={{ bottom: 'calc(0.5rem + max(var(--dice-bar-h, 0px), env(safe-area-inset-bottom)))' }}
    >
      BotV {__APP_VERSION__}
    </div>
  );
}
