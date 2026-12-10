// The adapter and web3.js inspect Web Crypto and Buffer when their modules load.
// Keep these side effects ahead of the first application import, including Metro.
require('react-native-get-random-values')
global.Buffer = require('buffer').Buffer
require('react-native-quick-crypto').install()
const { registerRootComponent } = require('expo')
registerRootComponent(require('./App').default)
