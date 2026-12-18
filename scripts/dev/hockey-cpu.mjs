// Optional local harness. No metrics endpoint or test flags are added to the game.
let onset = process.hrtime.bigint(),
  cpu = process.cpuUsage();
setInterval(() => {
  const now = process.hrtime.bigint(),
    used = process.cpuUsage(cpu);
  console.log(
    "Server CPU, percent of one core",
    (((used.user + used.system) * 1e5) / Number(now - onset)).toFixed(1),
  );
  cpu = process.cpuUsage();
  onset = now;
}, 2000).unref();
