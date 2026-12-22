const {getDefaultConfig, mergeConfig} = require('@react-native/metro-config');

module.exports = mergeConfig(getDefaultConfig(__dirname), {
  resolver: {
    platforms: ['windows', 'native'],
    blockList: [/[/\\]\.native-scaffold[/\\].*/, /[/\\]windows[/\\].*/],
    resolveRequest: (context, moduleName, platform) => {
      if (platform === 'windows' && moduleName === 'react-native') {
        return context.resolveRequest(context, 'react-native-windows', platform);
      }
      return context.resolveRequest(context, moduleName, platform);
    },
  },
});
