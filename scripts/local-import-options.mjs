import { isAbsolute } from "node:path";
export function importOptions(args) {
  const options = { apply: false };
  for (let i = 0; i < args.length; i++) {
    const flag = args[i];
    if (flag === "--apply") {
      if (options.apply) throw Error("Duplicate --apply");
      options.apply = true;
      continue;
    }
    if (!["--source", "--expected-sha256"].includes(flag))
      throw Error("Unknown import option");
    const key = flag === "--source" ? "source" : "expectedSourceSha256";
    if (
      options[key] !== undefined ||
      !args[i + 1] ||
      args[i + 1].startsWith("--")
    )
      throw Error("Missing or duplicate import value");
    options[key] = args[++i];
  }
  if (!options.source || !isAbsolute(options.source))
    throw Error("Provide an absolute --source JSON path");
  if (
    options.expectedSourceSha256 &&
    !/^[a-f0-9]{64}$/.test(options.expectedSourceSha256)
  )
    throw Error("Invalid --expected-sha256");
  if (options.apply && !options.expectedSourceSha256)
    throw Error("--apply requires the reviewed --expected-sha256");
  return options;
}
