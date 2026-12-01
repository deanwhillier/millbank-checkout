import {IAddress, ICountryInformation} from '@boldcommerce/checkout-frontend-library';

const isFilled = (value: unknown): boolean => typeof value === 'string' && value.trim() !== '';

// An address is ready to validate once the fields the shopper must fill are present: names, street, city, country,
// plus province and postal code when the chosen country shows them.
export function isAddressComplete(address: Partial<IAddress> | undefined | null, countries: Array<ICountryInformation> | undefined): boolean {
    if (!address) {
        return false;
    }
    if (!isFilled(address.first_name) || !isFilled(address.last_name) || !isFilled(address.address_line_1)
        || !isFilled(address.city) || !isFilled(address.country_code)) {
        return false;
    }
    const country = (countries ?? []).find(c => c.iso_code === address.country_code);
    if (!country) {
        return false;
    }
    if (country.show_province && !isFilled(address.province_code)) {
        return false;
    }
    if (country.show_postal_code && !isFilled(address.postal_code)) {
        return false;
    }
    return true;
}
