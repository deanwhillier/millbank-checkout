import {IAddress} from '@boldcommerce/checkout-frontend-library';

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
