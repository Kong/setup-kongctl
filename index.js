const tc = require("@actions/tool-cache");
const core = require("@actions/core");
const github = require("@actions/github");
const semver = require("semver");
const createWrapper = require("actions-output-wrapper");

async function action() {
  let version = core.getInput("kongctl-version", { required: false });

  if (!version) {
    // Fetch the latest release version
    const myToken = core.getInput("token");
    const octokit = github.getOctokit(myToken);
    const { data: releases } = await octokit.rest.repos.listReleases({
      owner: "Kong",
      repo: "kongctl",
    });

    if (!releases.length) {
      throw new Error(`No releases found in kong/kongctl`);
    }

    for(let i=0; i < releases.length; i++) {
      if(releases[i].prerelease) {
        continue;
      }

      version = releases[i].tag_name.replace(/^v/, "");
      break;
    }

    if (!version) {
      throw new Error(`No releases (excluding prereleases) found in kong/kongctl`);
    }
  }

  const semverVersion = semver.valid(semver.coerce(version));

  if (!semverVersion) {
    throw new Error(`Invalid version provided: '${version}'`);
  }

  let os = getPlatform(process.platform);
  let arch = getArch(process.arch);

  const fullVersion = `${semverVersion}-${os}`;
  console.log(`Installing kongctl version ${fullVersion}`);

  let kongctlDirectory = tc.find("kongctl", fullVersion);
  if (!kongctlDirectory) {
    const versionUrl = `https://github.com/Kong/kongctl/releases/download/v${semverVersion}/kongctl_${os}_${arch}.zip`;
    const kongctlPath = await tc.downloadTool(versionUrl);

    const kongctlExtractedFolder = await tc.extractZip(
      kongctlPath,
      `kongctl-${fullVersion}`
    );

    kongctlDirectory = await tc.cacheDir(kongctlExtractedFolder, "kongctl", fullVersion);
  }

  core.addPath(kongctlDirectory);
  if (core.getInput("wrapper") === "true") {
    await createWrapper({
      originalName: "kongctl",
    });
  }
}

function getPlatform(platform) {
  if (platform === "win32") {
    return "windows";
  }

  if (process.platform === "darwin") {
    return "darwin";
  }

  return "linux";
}

function getArch(arch) {
  if (process.arch === "x64") {
    return "amd64";
  }

  return process.arch;
}

if (require.main === module) {
  action();
}

module.exports = action;
