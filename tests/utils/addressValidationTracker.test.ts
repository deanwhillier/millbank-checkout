import {clearAddressPosted, isAddressHeldByBold, markAddressPosted} from 'src/utils';

describe('isAddressHeldByBold', () => {
    const posted = {first_name: 'A', last_name: 'B', address_line_1: '1 Main St', city: 'Town', country_code: 'US', province_code: 'NY', postal_code: 't2p1j9'};
    const normalized = {...posted, postal_code: 'T2P 1J9', city: 'TOWN'};

    beforeEach(() => clearAddressPosted());

    test('held when redux equals Bold\'s copy', () => {
        expect(isAddressHeldByBold('shipping', posted, {...posted})).toBe(true);
    });

    test('not held when neither Bold\'s copy nor a posted record matches', () => {
        expect(isAddressHeldByBold('shipping', posted, normalized)).toBe(false);
    });

    test('held when Bold normalized the address we posted, as long as its copy is unchanged since', () => {
        markAddressPosted('shipping', posted, normalized);
        expect(isAddressHeldByBold('shipping', posted, normalized)).toBe(true);
    });

    test('not held once redux was edited or Bold\'s copy changed', () => {
        markAddressPosted('shipping', posted, normalized);
        expect(isAddressHeldByBold('shipping', {...posted, address_line_1: '2 Main St'}, normalized)).toBe(false);
        expect(isAddressHeldByBold('shipping', posted, {...normalized, address_line_1: 'other'})).toBe(false);
    });

    test('records are per address type', () => {
        markAddressPosted('shipping', posted, normalized);
        expect(isAddressHeldByBold('billing', posted, normalized)).toBe(false);
    });
});
