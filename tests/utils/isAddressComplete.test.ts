import {isAddressComplete} from 'src/utils';
import {ICountryInformation} from '@boldcommerce/checkout-frontend-library';

describe('isAddressComplete', () => {
    const countries = [
        {iso_code: 'US', show_province: true, show_postal_code: true},
        {iso_code: 'HK', show_province: false, show_postal_code: false},
    ] as Array<ICountryInformation>;
    const complete = {first_name: 'A', last_name: 'B', address_line_1: '1 Main St', city: 'Town', country_code: 'US', province_code: 'NY', postal_code: '10001'};

    test('a full address is complete', () => {
        expect(isAddressComplete(complete, countries)).toBe(true);
    });

    test.each(['first_name', 'last_name', 'address_line_1', 'city', 'country_code', 'province_code', 'postal_code'])('missing or blank %s is not complete', (field) => {
        expect(isAddressComplete({...complete, [field]: ''}, countries)).toBe(false);
        expect(isAddressComplete({...complete, [field]: '  '}, countries)).toBe(false);
    });

    test('province and postal code are not needed when the country does not show them', () => {
        expect(isAddressComplete({...complete, country_code: 'HK', province_code: '', postal_code: ''}, countries)).toBe(true);
    });

    test('unknown country, missing address or no countries is not complete', () => {
        expect(isAddressComplete({...complete, country_code: 'ZZ'}, countries)).toBe(false);
        expect(isAddressComplete(undefined, countries)).toBe(false);
        expect(isAddressComplete(complete, undefined)).toBe(false);
    });
});
