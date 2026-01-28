const action = require("./index");
const tc = require("@actions/tool-cache");
const core = require("@actions/core");
const mockEnv = require("mocked-env");

const nock = require("nock");
nock.disableNetConnect();

jest.mock("actions-output-wrapper");
let createWrapper = require("actions-output-wrapper");

let originalPlatform;
let originalArch;
let restore;
let restoreTest;

beforeEach(() => {
  restore = mockEnv({
    INPUT_TOKEN: "this_token_is_not_used_due_to_mocks",
  });
  restoreTest = () => {};

  jest.spyOn(console, "log").mockImplementation();
  createWrapper.mockClear();
  originalPlatform = process.platform;
  originalArch = process.arch;
});

afterEach(() => {
  jest.restoreAllMocks();
  restore();
  restoreTest();
  if (!nock.isDone()) {
    throw new Error(
      `Not all nock interceptors were used: ${JSON.stringify(
        nock.pendingMocks()
      )}`
    );
  }
  nock.cleanAll();
  setPlatform(originalPlatform);
  setArch(originalArch);
});

describe("automatic version fetching", () => {
  it("does not fetch when a version is provided", async () => {
    // No call to nock(), so no HTTP traffic expected
    restoreTest = mockEnv({
      "INPUT_KONGCTL-VERSION": "0.3.8",
    });
    setPlatform("linux");
    mockToolIsInCache(true);
    mockExtraction();

    await action();
    expect(console.log).toBeCalledWith(`Installing kongctl version 0.3.8-linux`);
  });

  it("fetches the latest version when no version is provided", async () => {
    nock("https://api.github.com")
      .get("/repos/Kong/kongctl/releases")
      .reply(200, [
        {
          tag_name: "v0.3.8",
        },
      ]);

    setPlatform("linux");
    mockToolIsInCache(true);
    mockExtraction();

    await action();
    expect(console.log).toBeCalledWith(`Installing kongctl version 0.3.8-linux`);
  });

  it("fails when there are no releases and no specific version is provided", async () => {
    nock("https://api.github.com")
      .get("/repos/Kong/kongctl/releases")
      .reply(200, []);

    try {
      await action();
    } catch (e) {
      expect(e.message).toBe("No releases found in kong/kongctl");
    }
  });
});

describe("version parsing", () => {
  it("throws when an invalid version is provided", async () => {
    restoreTest = mockEnv({
      "INPUT_KONGCTL-VERSION": "banana",
    });
    expect(action).rejects.toThrow("Invalid version provided: 'banana'");
  });

  const cases = [
    ["0.3.8", "0.3.8"],
    ["0.3", "0.3.0"],
    ["0.2", "0.2.0"],
    ["0.2.4", "0.2.4"],
    ["0.4.0-beta2", "0.4.0"],
  ];

  test.each(cases)(
    `accepts a valid semver input (%s)`,
    async (version, expected) => {
      restoreTest = mockEnv({
        "INPUT_KONGCTL-VERSION": version,
      });

      setPlatform("linux");
      mockToolIsInCache(true);
      mockExtraction();

      await action();
      expect(console.log).toBeCalledWith(
        `Installing kongctl version ${expected}-linux`
      );
    }
  );
});

describe("install", () => {
  it("does not download if the file is in the cache", async () => {
    restoreTest = mockEnv({
      "INPUT_KONGCTL-VERSION": "0.3.8",
    });

    jest.spyOn(core, "addPath");
    jest.spyOn(tc, "downloadTool");

    setPlatform("linux");
    mockToolIsInCache(true);
    mockExtraction();

    await action();

    expect(tc.downloadTool).toBeCalledTimes(0);
    expect(core.addPath).toBeCalledWith("/path/to/kongctl");
  });

  it("downloads if it is not in the cache", async () => {
    restoreTest = mockEnv({
      "INPUT_KONGCTL-VERSION": "0.3.8",
    });

    setPlatform("linux");
    setArch("amd64");
    mockToolIsInCache(false);
    mockTcDownload();
    mockExtraction();

    await action();

    const versionUrl = `https://github.com/Kong/kongctl/releases/download/v0.3.8/kongctl_linux_amd64.zip`;

    expect(tc.downloadTool).toBeCalledWith(versionUrl);
    expect(tc.extractZip).toBeCalledWith(
      "./kongctl-downloaded",
      "kongctl-0.3.8-linux"
    );
    expect(core.addPath).toBeCalledWith("/path/to/extracted/kongctl");
  });

  const osCases = [
    ["default", "linux"],
    ["linux", "linux"],
    ["win32", "windows"],
    ["darwin", "darwin"],
  ];

  test.each(osCases)("downloads correctly for %s", async (platform, os) => {
    restoreTest = mockEnv({
      "INPUT_KONGCTL-VERSION": "0.3.8",
    });

    setPlatform(platform);
    setArch("amd64");
    mockToolIsInCache(false);
    mockTcDownload();
    mockExtraction();

    await action();

    expect(tc.downloadTool).toBeCalledWith(
      `https://github.com/Kong/kongctl/releases/download/v0.3.8/kongctl_${os}_amd64.zip`
    );
  });

  const archCases = [
    ["x64", "amd64"],
    ["arm64", "arm64"],
  ];

  test.each(archCases)("downloads correctly for %s", async (node_arch, arch) => {
    restoreTest = mockEnv({
      "INPUT_KONGCTL-VERSION": "0.3.8",
    });

    setPlatform("linux");
    setArch(node_arch);
    mockToolIsInCache(false);
    mockTcDownload();
    mockExtraction();

    await action();

    expect(tc.downloadTool).toBeCalledWith(
      `https://github.com/Kong/kongctl/releases/download/v0.3.8/kongctl_linux_${arch}.zip`
    );
  });
});

describe("wrapper", () => {
  it("does not apply the wrapper by default", async () => {
    restoreTest = mockEnv({
      "INPUT_KONGCTL-VERSION": "0.3.8",
      INPUT_WRAPPER: "false",
    });

    setPlatform("linux");
    mockToolIsInCache(true);
    mockExtraction();

    await action();

    expect(createWrapper).toBeCalledTimes(0);
  });

  it("applies the wrapper when enabled", async () => {
    restoreTest = mockEnv({
      "INPUT_KONGCTL-VERSION": "0.3.8",
      INPUT_WRAPPER: "true",
    });

    setPlatform("linux");
    mockToolIsInCache(true);
    mockExtraction();

    await action();

    expect(createWrapper).toBeCalledTimes(1);
  });
});

function mockToolIsInCache(exists) {
  const path = exists ? "/path/to/kongctl" : "";
  jest.spyOn(tc, "find").mockImplementationOnce(() => path);
}

function setPlatform(platform) {
  Object.defineProperty(process, "platform", {
    value: platform,
  });
}

function setArch(arch) {
  Object.defineProperty(process, "arch", {
    value: arch,
  });
}

function mockTcDownload() {
  jest
    .spyOn(tc, "downloadTool")
    .mockImplementationOnce(() => "./kongctl-downloaded");
}

function mockTcExtractZip() {
  jest
    .spyOn(tc, "extractZip")
    .mockImplementationOnce(() => "./kongctl-extracted-local");
}

function mockTcCacheDir() {
  jest
    .spyOn(tc, "cacheDir")
    .mockImplementationOnce(() => "/path/to/extracted/kongctl");
}

function mockCoreAddPath() {
  jest.spyOn(core, "addPath").mockImplementationOnce(() => {});
}

function mockExtraction() {
  mockTcExtractZip();
  mockTcCacheDir();
  mockCoreAddPath();
}
