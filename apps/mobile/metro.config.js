// Monorepo Metro config: watch the workspace root so @chiya/* packages resolve.
const { getDefaultConfig } = require("expo/metro-config");

const projectRoot = __dirname;
module.exports = getDefaultConfig(projectRoot);
