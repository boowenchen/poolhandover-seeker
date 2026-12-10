import { NativeModules } from 'react-native';
import type {WatchChange} from './watch';

interface HandoverAndroid {
  syncWidget(oldName: string, nextName: string, status: string, updated: number,
    oldAddress: string, nextAddress: string, mint: string, origin: string): Promise<void>;
  watchHistory(): Promise<string>;
  checkWatchedPair(): Promise<void>;
  copyText(text: string): Promise<void>;
  readClipboard(): Promise<string>;
  requestPinWidget(): Promise<boolean>;
  watchBackendNetwork(enabled: boolean): Promise<boolean>;
}

const android = NativeModules.PoolHandoverAndroid as HandoverAndroid;

export function syncWidget(oldName: string, nextName: string, status: string, updatedUtc: string,
  oldAddress: string, nextAddress: string, mint: string, origin: string): Promise<void> {
  return android.syncWidget(oldName, nextName, status, Date.parse(updatedUtc), oldAddress, nextAddress,mint,origin);
}

export const watchHistory = async (): Promise<WatchChange[]> => JSON.parse(await android.watchHistory());
export const checkWatchedPair = (): Promise<void> => android.checkWatchedPair();

export const copyText = (text: string): Promise<void> => android.copyText(text);
export const readClipboard = (): Promise<string> => android.readClipboard();
export const requestPinWidget = (): Promise<boolean> => android.requestPinWidget();
export const watchBackendNetwork = (enabled:boolean): Promise<boolean> => android.watchBackendNetwork(enabled);
