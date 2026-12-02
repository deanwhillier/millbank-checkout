import {IAddressType, ICustomer, IDiscount, ILineItem, IShippingLine} from '@boldcommerce/checkout-frontend-library';
import {
    formatGoogleAdsUserData,
    GOOGLE_ADS_CLEAR_TIMEOUT_MS,
    getGoogleAdsConversionValue,
    orderCompleteAnalytics,
    orderCompleteForGoogleAds,
    toE164,
} from 'src/analytics';
import {ITotals} from 'src/types';

const makeLine = (price: number, quantity = 1, fees: Array<{amount: number, name: string}> = []): ILineItem => ({
    product_data: {sku: `sku-${price}`, product_title: 'Product', title: 'Variant', price, quantity},
    taxes: [],
    fees,
    discounts: [],
} as unknown as ILineItem);

const makeDiscount = (value: number, code = 'CODE', text = 'Some discount'): IDiscount => ({code, text, value, valid: true});

const customer = {
    platform_id: null,
    public_id: null,
    first_name: 'Cust',
    last_name: 'Omer',
    email_address: '  Test.User@Example.COM ',
    accepts_marketing: false,
    saved_addresses: [],
} as ICustomer;

const makeAddresses = (billing: Record<string, string> = {}): IAddressType => ({
    billing: {
        first_name: 'Ada',
        last_name: 'Lovelace',
        address_line_1: '1 Test Street',
        address_line_2: '',
        city: 'Toronto',
        province: 'Ontario',
        province_code: 'ON',
        postal_code: 'M5V 1A1',
        country: 'Canada',
        country_code: 'ca',
        business_name: '',
        phone_number: '(416) 555-0123',
        ...billing,
    },
    shipping: {},
} as unknown as IAddressType);

const totals: ITotals = {
    totalSubtotal: 10000,
    totalOrder: 12345,
    totalAmountDue: 0,
    totalAdditionalFees: 0,
    totalPaid: 0,
    totalFees: 0,
    totalTaxes: 1300,
    totalDiscounts: 0,
};
const shipping: IShippingLine = {id: 'ship_1', description: 'Ground', amount: 1045, code: ''};

describe('Google Ads purchase conversion', () => {
    const gtagMock = jest.fn();

    beforeEach(() => {
        gtagMock.mockReset();
        window['gtag'] = gtagMock;
        window['google_analytics_tracking_id'] = 'G-TEST';
        window['google_analytics_is_customized'] = undefined;
        window.GOOGLE_ADS = {id: 'AW-TEST', signupLabel: 'signup-label', purchaseLabel: 'test-label'};
        window.Termly = {getConsentState: () => ({advertising: true})};
    });

    afterEach(() => {
        delete window.GOOGLE_ADS;
        delete window.Termly;
        delete window['gtag'];
        delete window['google_analytics_tracking_id'];
    });

    describe('toE164', () => {
        test.each([
            ['(416) 555-0123', '+14165550123'],
            ['416-555-0123', '+14165550123'],
            ['1 416 555 0123', '+14165550123'],
            ['+1 (416) 555-0123', '+14165550123'],
        ])('valid %s', (input, expected) => {
            expect(toE164(input)).toBe(expected);
        });

        test.each([['555-0123'], ['2 416 555 0123'], ['441632960123'], ['123456789012'], [''], [undefined], [null]])('invalid %s is dropped', (input) => {
            expect(toE164(input)).toBe('');
        });
    });

    describe('formatGoogleAdsUserData', () => {
        test('maps customer and billing address, lowercasing the email', () => {
            expect(formatGoogleAdsUserData(customer, makeAddresses())).toStrictEqual({
                email: 'test.user@example.com',
                phone_number: '+14165550123',
                address: {
                    first_name: 'Ada',
                    last_name: 'Lovelace',
                    street: '1 Test Street',
                    city: 'Toronto',
                    region: 'ON',
                    postal_code: 'M5V 1A1',
                    country: 'CA',
                },
            });
        });

        test('omits an invalid phone and empty address fields', () => {
            const result = formatGoogleAdsUserData(customer, makeAddresses({
                phone_number: '12345', address_line_1: '', city: '  ', province_code: '', postal_code: '',
            }));
            expect(result.phone_number).toBeUndefined();
            expect(result.address).toStrictEqual({first_name: 'Ada', last_name: 'Lovelace', country: 'CA'});
        });

        test('omits address entirely when every field is empty, and an invalid country', () => {
            const empty = {
                first_name: '', last_name: '', address_line_1: '', city: '', province_code: '', postal_code: '', country_code: 'Canada',
            };
            const result = formatGoogleAdsUserData({...customer, first_name: '', last_name: '', email_address: ''}, makeAddresses({...empty, phone_number: ''}));
            expect(result).toStrictEqual({});
        });

        test('falls back to the customer name when the billing name is empty', () => {
            const result = formatGoogleAdsUserData(customer, makeAddresses({first_name: '', last_name: ''}));
            expect(result.address).toMatchObject({first_name: 'Cust', last_name: 'Omer'});
        });
    });

    describe('getGoogleAdsConversionValue', () => {
        test('is a number in dollars with two decimals', () => {
            const value = getGoogleAdsConversionValue([makeLine(1999, 2), makeLine(501)], []);
            expect(typeof value).toBe('number');
            expect(value).toBe(44.99);
        });

        test('subtracts product and order discounts', () => {
            expect(getGoogleAdsConversionValue([makeLine(5000, 2)], [makeDiscount(1000), makeDiscount(250)])).toBe(87.5);
        });

        test('excludes line-item fees', () => {
            expect(getGoogleAdsConversionValue([makeLine(5000, 1, [{amount: 700, name: 'Eco fee'}])], [])).toBe(50);
        });

        test('subtracts a rebate (negative-price) line from the value', () => {
            expect(getGoogleAdsConversionValue([makeLine(10000), makeLine(-2000)], [])).toBe(80);
        });

        test('a rebate larger than the subtotal clamps to 0', () => {
            expect(getGoogleAdsConversionValue([makeLine(1000), makeLine(-5000)], [])).toBe(0);
        });

        test('is clamped at 0', () => {
            expect(getGoogleAdsConversionValue([makeLine(1000)], [makeDiscount(5000)])).toBe(0);
            expect(getGoogleAdsConversionValue([], [])).toBe(0);
        });

        test('$0 swag and gift-card lines add nothing', () => {
            const swag = makeLine(0);
            const giftCard = makeLine(0);
            expect(getGoogleAdsConversionValue([makeLine(4000), swag, giftCard], [])).toBe(40);
        });

        test('rounds fractional cents to two decimals', () => {
            expect(getGoogleAdsConversionValue([makeLine(333.4)], [])).toBe(3.33);
        });
    });

    describe('orderCompleteForGoogleAds', () => {
        const run = () => orderCompleteForGoogleAds(customer, makeAddresses(), [makeLine(5000, 2)], 'CAD', [makeDiscount(1000)], 'order-123');

        test('sets user_data and then sends the conversion with the exact payload', () => {
            run();
            expect(gtagMock).toHaveBeenCalledTimes(2);
            expect(gtagMock.mock.calls[0][0]).toBe('set');
            expect(gtagMock.mock.calls[0][1]).toBe('user_data');
            expect(gtagMock.mock.calls[0][2]).toMatchObject({email: 'test.user@example.com', phone_number: '+14165550123'});
            expect(gtagMock.mock.calls[1]).toEqual(['event', 'conversion', {
                send_to: 'AW-TEST/test-label',
                value: 90,
                currency: 'CAD',
                transaction_id: 'order-123',
                event_callback: expect.any(Function),
            }]);
            expect(typeof gtagMock.mock.calls[1][2].value).toBe('number');
        });

        test('skips set user_data when the mapper returns an empty object, but still sends the conversion', () => {
            const emptyAddresses = makeAddresses({
                first_name: '', last_name: '', address_line_1: '', city: '', province_code: '', postal_code: '', country_code: '', phone_number: '',
            });
            const emptyCustomer = {...customer, first_name: '', last_name: '', email_address: ''} as ICustomer;
            orderCompleteForGoogleAds(emptyCustomer, emptyAddresses, [makeLine(5000, 2)], 'CAD', [makeDiscount(1000)], 'order-123');
            expect(gtagMock).toHaveBeenCalledTimes(1);
            expect(gtagMock.mock.calls[0]).toEqual(['event', 'conversion', {
                send_to: 'AW-TEST/test-label',
                value: 90,
                currency: 'CAD',
                transaction_id: 'order-123',
            }]);
        });

        describe('advertising consent (Termly)', () => {
            const conversionOnly = () => {
                expect(gtagMock).toHaveBeenCalledTimes(1);
                expect(gtagMock.mock.calls[0]).toEqual(['event', 'conversion', {
                    send_to: 'AW-TEST/test-label',
                    value: 90,
                    currency: 'CAD',
                    transaction_id: 'order-123',
                }]);
            };

            beforeEach(() => {
                jest.useFakeTimers();
                window.dataLayer = [];
            });

            afterEach(() => {
                jest.useRealTimers();
                delete window.dataLayer;
            });

            test('granted: user_data, conversion with callback, and the clearing timer', () => {
                run();
                expect(gtagMock.mock.calls.map(c => c[1])).toEqual(['user_data', 'conversion']);
                expect(gtagMock.mock.calls[1][2].event_callback).toEqual(expect.any(Function));
                expect(jest.getTimerCount()).toBe(1);
            });

            test('denied: conversion only, no user_data, no timer', () => {
                window.Termly = {getConsentState: () => ({advertising: false})};
                run();
                conversionOnly();
                expect(jest.getTimerCount()).toBe(0);
            });

            const throwing = () => {
                throw new Error('not ready');
            };
            test.each<[string, unknown]>([
                ['Termly absent', undefined],
                ['getConsentState missing', {}],
                ['getConsentState throws', {getConsentState: throwing}],
                ['returns undefined', {getConsentState: () => undefined}],
                ['advertising missing', {getConsentState: () => ({})}],
                ['advertising is the string "true"', {getConsentState: () => ({advertising: 'true'})}],
                ['advertising is 1', {getConsentState: () => ({advertising: 1})}],
                ['returns a non-object', {getConsentState: () => 'granted'}],
            ])('%s: conversion only, no user_data, no timer', (_name, termly) => {
                window.Termly = termly as typeof window.Termly;
                run();
                conversionOnly();
                expect(jest.getTimerCount()).toBe(0);
            });
        });

        describe('clearing user data after sending', () => {
            const queued = (name: string) => window.dataLayer.filter(e => (e as unknown as ArrayLike<unknown>)[1] === name);

            beforeEach(() => {
                jest.useFakeTimers();
                window.dataLayer = [];
                gtagMock.mockImplementation(function () {
                    // eslint-disable-next-line prefer-rest-params
                    window.dataLayer.push(arguments as unknown as Record<string, unknown>);
                });
            });

            afterEach(() => {
                jest.useRealTimers();
                delete window.dataLayer;
            });

            test('user data stays queued until the conversion callback fires, then its entry is replaced in place', () => {
                const before = {event: 'before', foo: 'bar'};
                const after = {event: 'after'};
                window.dataLayer.push(before);
                run();
                window.dataLayer.push(after);
                const lengthBefore = window.dataLayer.length;
                const userData = gtagMock.mock.calls[0][2];
                const snapshot = JSON.parse(JSON.stringify(userData));
                const index = window.dataLayer.findIndex(e => (e as unknown as ArrayLike<unknown>)[1] === 'user_data');
                expect(queued('user_data')).toHaveLength(1);

                gtagMock.mock.calls[1][2].event_callback();

                expect(queued('user_data')).toHaveLength(0);
                expect(window.dataLayer).toHaveLength(lengthBefore);
                expect(window.dataLayer[index]).toEqual({});
                expect(queued('conversion')).toHaveLength(1);
                expect(window.dataLayer[0]).toBe(before);
                expect(window.dataLayer[lengthBefore - 1]).toBe(after);
                expect(before).toEqual({event: 'before', foo: 'bar'});
                expect(userData).toEqual(snapshot);
                expect(userData.email).toBe('test.user@example.com');
            });

            test('fallback timeout clears when the callback never fires', () => {
                run();
                jest.advanceTimersByTime(GOOGLE_ADS_CLEAR_TIMEOUT_MS - 1);
                expect(queued('user_data')).toHaveLength(1);
                jest.advanceTimersByTime(1);
                expect(queued('user_data')).toHaveLength(0);
                expect(queued('conversion')).toHaveLength(1);
            });

            test('clearing twice (callback then timeout) is harmless', () => {
                const other = {event: 'other'};
                run();
                gtagMock.mock.calls[1][2].event_callback();
                window.dataLayer.push(other);
                jest.advanceTimersByTime(GOOGLE_ADS_CLEAR_TIMEOUT_MS);
                expect(window.dataLayer).toContain(other);
            });

            test('another set user_data entry is left alone', () => {
                const foreign = ['set', 'user_data', {email: 'x@example.com'}];
                window.dataLayer.push(foreign as unknown as Record<string, unknown>);
                run();
                gtagMock.mock.calls[1][2].event_callback();
                expect(window.dataLayer).toContain(foreign);
                expect(foreign[2]).toEqual({email: 'x@example.com'});
            });

            test('a missing dataLayer does not throw', () => {
                run();
                delete window.dataLayer;
                expect(() => gtagMock.mock.calls[1][2].event_callback()).not.toThrow();
            });

            test('no user data: no callback, no timer', () => {
                const emptyAddresses = makeAddresses({
                    first_name: '', last_name: '', address_line_1: '', city: '', province_code: '', postal_code: '', country_code: '', phone_number: '',
                });
                const emptyCustomer = {...customer, first_name: '', last_name: '', email_address: ''} as ICustomer;
                orderCompleteForGoogleAds(emptyCustomer, emptyAddresses, [makeLine(5000, 2)], 'CAD', [], 'order-1');
                expect(gtagMock.mock.calls[0][2].event_callback).toBeUndefined();
                expect(jest.getTimerCount()).toBe(0);
            });

            test.each([
                ['no GOOGLE_ADS', undefined],
                ['blank label', {id: 'AW-TEST', purchaseLabel: ' '}],
            ])('inert path (%s) leaves the dataLayer untouched', (_name, ads) => {
                window.GOOGLE_ADS = ads;
                const other = {event: 'other'};
                window.dataLayer.push(other);
                run();
                expect(window.dataLayer).toEqual([other]);
                expect(jest.getTimerCount()).toBe(0);
            });

            test('inert path without gtag leaves the dataLayer untouched', () => {
                delete window['gtag'];
                const other = {event: 'other'};
                window.dataLayer.push(other);
                run();
                expect(window.dataLayer).toEqual([other]);
                expect(jest.getTimerCount()).toBe(0);
            });
        });

        test.each([
            ['no GOOGLE_ADS', undefined],
            ['missing id', {purchaseLabel: 'test-label'}],
            ['empty id', {id: '', purchaseLabel: 'test-label'}],
            ['missing label', {id: 'AW-TEST'}],
            ['empty label', {id: 'AW-TEST', purchaseLabel: ''}],
            ['blank label', {id: 'AW-TEST', purchaseLabel: '  '}],
        ])('sends nothing with %s', (_name, ads) => {
            window.GOOGLE_ADS = ads;
            run();
            expect(gtagMock).not.toHaveBeenCalled();
        });

        test('sends nothing when gtag is absent', () => {
            delete window['gtag'];
            expect(run).not.toThrow();
            expect(gtagMock).not.toHaveBeenCalled();
        });

        test('a throwing gtag is swallowed', () => {
            gtagMock.mockImplementation(() => {
                throw new Error('gtag failed');
            });
            expect(run).not.toThrow();
        });

        test('malformed input is swallowed', () => {
            expect(() => orderCompleteForGoogleAds(undefined as unknown as ICustomer, undefined as unknown as IAddressType, undefined as unknown as Array<ILineItem>, 'CAD', undefined as unknown as Array<IDiscount>, 'x')).not.toThrow();
        });
    });

    describe('orderCompleteAnalytics integration', () => {
        const call = () => orderCompleteAnalytics(customer, makeAddresses(), [makeLine(5000, 2)], 'CAD', totals, shipping, 'order-123', [makeDiscount(1000)]);

        test('GA4 purchase is unchanged and the Ads conversion fires after it', () => {
            call();
            const ga4Index = gtagMock.mock.calls.findIndex(c => c[0] === 'event' && c[1] === 'purchase');
            const adsIndex = gtagMock.mock.calls.findIndex(c => c[0] === 'event' && c[1] === 'conversion');
            expect(ga4Index).toBeGreaterThanOrEqual(0);
            expect(adsIndex).toBeGreaterThan(ga4Index);
            expect(gtagMock.mock.calls[ga4Index][2]).toStrictEqual({
                currency: 'CAD',
                transaction_id: 'order-123',
                value: '123.45',
                shipping: '10.45',
                tax: '13.00',
                coupon: 'CODE',
                items: [{
                    item_id: 'sku-5000',
                    item_name: 'Product',
                    item_variant: 'Variant',
                    price: '50.00',
                    quantity: 2,
                }],
            });
            expect(gtagMock.mock.calls[adsIndex][2].value).toBe(90);
        });

        test('a throwing gtag never propagates out of orderCompleteAnalytics', () => {
            gtagMock.mockImplementation((_a: string, name: string) => {
                if (name === 'conversion' || name === 'user_data') {
                    throw new Error('ads failed');
                }
            });
            expect(call).not.toThrow();
        });

        test('with no purchase label only GA4 is sent', () => {
            window.GOOGLE_ADS = {id: 'AW-TEST', purchaseLabel: ''};
            call();
            expect(gtagMock.mock.calls.some(c => c[1] === 'conversion' || c[1] === 'user_data')).toBe(false);
            expect(gtagMock.mock.calls.some(c => c[1] === 'purchase')).toBe(true);
        });
    });
});
