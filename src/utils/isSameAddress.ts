import {IAddress} from '@boldcommerce/checkout-frontend-library';

type OptionalAddress = undefined | null | Partial<IAddress>;

const normalize = (value: unknown): unknown => typeof value === 'string' ? value.trim().toLowerCase() : value;

/**
 * Strict comparison that decides whether an address has to be posted again: every field must match, ignoring only
 * letter case, spaces around the value and the id. Unlike compareAddresses it never treats different words as the
 * same (an abbreviation list can't tell 'Pine' from 'Pike'), so any edit that changes what Bold would be asked
 * is posted. compareAddresses stays for display and matching uses.
 */
export const isSameAddress = (address1: OptionalAddress, address2: OptionalAddress): boolean => {
    if (!address1 && !address2) {
        return true;
    }
    if (!address1 || !address2) {
        return false;
    }
    const fields = new Set([...Object.keys(address1), ...Object.keys(address2)]);
    for (const field of fields) {
        if (field.toLowerCase() === 'id') {
            continue;
        }
        const value1 = normalize((address1 as {[key: string]: unknown})[field]);
        const value2 = normalize((address2 as {[key: string]: unknown})[field]);
        // an absent value, null and an empty string all mean "nothing entered"
        if (value1 === value2 || (!value1 && !value2)) {
            continue;
        }
        return false;
    }
    return true;
};
