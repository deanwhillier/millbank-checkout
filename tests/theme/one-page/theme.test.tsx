import React from 'react';
import {render} from '@testing-library/react';
import {Provider} from 'react-redux';
import Theme from 'src/themes/one-page/theme';
import * as Store from 'src/store';

jest.mock('src/hooks', () => ({
    useSetApiCallOnEvent: jest.fn(),
    useSetDefaultLanguageIso: jest.fn(),
    useWindowDimensions: jest.fn(),
    useDebounceCustomer: jest.fn(),
    useGetGeneralSettingCheckoutFields: jest.fn(),
    useFraudTools: jest.fn(),
}));
jest.mock('src/components', () => ({Overlay: () => null, StandaloneHooks: () => null}));
jest.mock('src/themes/one-page/pages', () => ({ThemePage: () => <div data-testid='theme-page'/>}));
jest.mock('src/pages', () => ({
    ThankYouPage: () => <div data-testid='thank-you-page'/>,
    SessionExpiredPage: () => null,
    OutOfStockPage: () => null,
    ProcessPage: () => null,
}));
jest.mock('src/utils', () => ({getDefaultBillingType: jest.fn(), setHook: jest.fn()}));

describe('one-page Theme routing', () => {
    const fetchMock = jest.fn();
    const replace = jest.fn();
    const originalLocation = window.location;
    const originalFetch = global.fetch;

    beforeAll(() => {
        // live getters so the router still reads the real URL; only replace() is observable
        Object.defineProperty(window, 'location', {configurable: true, value: {
            get pathname() { return originalLocation.pathname; },
            get search() { return originalLocation.search; },
            get hash() { return originalLocation.hash; },
            get href() { return originalLocation.href; },
            replace,
        }});
    });

    afterAll(() => {
        Object.defineProperty(window, 'location', {configurable: true, value: originalLocation});
    });

    beforeEach(() => {
        jest.clearAllMocks();
        (global as {fetch: unknown}).fetch = fetchMock;
    });

    afterEach(() => {
        window.history.pushState(null, '', '/');
        (global as {fetch: unknown}).fetch = originalFetch;
    });

    test('thank_you (the fallback reload landing) renders ThankYouPage, not ThemePage: no fetch, no reload', () => {
        window.history.pushState(null, '', '/shopify/test/experience/thank_you?public_order_id=abc');
        const {queryByTestId} = render(<Provider store={Store.initializeStore()}><Theme/></Provider>);
        expect(queryByTestId('thank-you-page')).not.toBeNull();
        expect(queryByTestId('theme-page')).toBeNull();
        expect(fetchMock).not.toHaveBeenCalled();
        expect(replace).not.toHaveBeenCalled();
    });

    test('the experience route renders ThemePage', () => {
        window.history.pushState(null, '', '/shopify/test/experience');
        const {queryByTestId} = render(<Provider store={Store.initializeStore()}><Theme/></Provider>);
        expect(queryByTestId('theme-page')).not.toBeNull();
        expect(queryByTestId('thank-you-page')).toBeNull();
    });
});
