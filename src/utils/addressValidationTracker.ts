import {IAddress} from '@boldcommerce/checkout-frontend-library';
import {compareAddresses} from 'src/utils/compareAddresses';

const TRACKED_FIELDS = [
    'first_name', 'last_name', 'business_name', 'address_line_1', 'address_line_2', 'city',
    'province', 'province_code', 'country', 'country_code', 'postal_code', 'phone_number',
];

const lastAttempted: {[type: string]: string} = {};

function addressKey(address: Partial<IAddress> | undefined | null): string {
    const source = (address ?? {}) as {[key: string]: unknown};
    return JSON.stringify(TRACKED_FIELDS.map(field => {
        const value = source[field];
        return typeof value === 'string' ? value.trim().toLowerCase() : '';
    }));
}

// Remembers the last address sent to validate_address for each address type, so a blur without an edit doesn't call again.
export function markAddressAttempted(type: string, address: Partial<IAddress> | undefined | null): void {
    lastAttempted[type] = addressKey(address);
}

export function wasAddressAttempted(type: string, address: Partial<IAddress> | undefined | null): boolean {
    return lastAttempted[type] !== undefined && lastAttempted[type] === addressKey(address);
}

export function clearAddressAttempted(type?: string): void {
    if (type) {
        delete lastAttempted[type];
    } else {
        Object.keys(lastAttempted).forEach(key => delete lastAttempted[key]);
    }
}

// Address types whose last validation was not accepted. While set, the address is validated again even when it equals
// the one Bold holds: the shopper may have edited it back, and the error and the valid flags still need redoing.
const rejected: {[type: string]: boolean} = {};

export function markAddressRejected(type: string): void {
    rejected[type] = true;
}

export function wasAddressRejected(type: string): boolean {
    return rejected[type] === true;
}

export function clearAddressRejected(type?: string): void {
    if (type) {
        delete rejected[type];
    } else {
        Object.keys(rejected).forEach(key => delete rejected[key]);
    }
}

/*
 * What we last posted successfully, and what Bold's copy looked like right after. Bold may normalize an address in its
 * answer ('t2p1j9' -> 'T2P 1J9'), so redux can never equal the library copy again: the address counts as held by Bold when
 * redux equals what was posted and Bold's copy has not changed since.
 */
const lastPosted: {[type: string]: {posted: Partial<IAddress>, libraryAfter: Partial<IAddress>}} = {};

export function markAddressPosted(type: string, posted: Partial<IAddress>, libraryAfter: Partial<IAddress>): void {
    lastPosted[type] = {posted: {...posted}, libraryAfter: {...libraryAfter}};
}

export function clearAddressPosted(type?: string): void {
    if (type) {
        delete lastPosted[type];
    } else {
        Object.keys(lastPosted).forEach(key => delete lastPosted[key]);
    }
}

export function isAddressHeldByBold(type: string, address: Partial<IAddress>, libraryAddress: Partial<IAddress>): boolean {
    if (compareAddresses(address, libraryAddress)) {
        return true;
    }
    const record = lastPosted[type];
    return !!record && compareAddresses(address, record.posted) && compareAddresses(libraryAddress, record.libraryAfter);
}
