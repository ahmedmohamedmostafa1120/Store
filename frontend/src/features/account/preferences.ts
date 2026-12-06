import { useStoredState } from '@/lib/storage';
import type { ShippingAddress } from '@/lib/types';
import type { SizeSystem } from '@/lib/sizes';

/** Saved locally: the backend has no profile endpoints for sizes or address books yet. */
export type SavedAddress = ShippingAddress & { id: string; label: string; isDefault?: boolean };

export const useSavedSizes = () => useStoredState<number[]>('prefs:sizes', []);
export const useSizeSystem = () => useStoredState<SizeSystem>('prefs:size-system', 'US');
export const useSavedAddresses = () => useStoredState<SavedAddress[]>('prefs:addresses', []);
