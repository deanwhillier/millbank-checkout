import {mocked} from 'jest-mock';
import {getApplicationState} from '@boldcommerce/checkout-frontend-library';
import {onRequireOrderData} from 'src/eps';
import {initialDataMock} from 'src/mocks';
import {getTotals} from 'src/utils';
import {forgetShippingChoice, getRememberedShippingCode, rememberWalletShippingTap} from 'src/utils/shippingLineChoice';
import {ITotals} from 'src/types';
import {getWalletOrderTotalShown, isWalletOrderTotalStale, markWalletOrderTotalStale, resetWalletOrderTotal, setWalletOrderTotalShown} from 'src/eps/walletOrderTotal';

jest.mock('@boldcommerce/checkout-frontend-library/lib/state');
jest.mock('src/utils/getTotals');

const getApplicationStateMock = mocked(getApplicationState, true);
const getTotalsMock = mocked(getTotals, true);

describe('testing onRequireOrderData', () => {

    beforeEach(() => {
        jest.resetAllMocks();
        const total: ITotals = {totalSubtotal: 2999, totalFees:0, totalTaxes:0, totalAdditionalFees:0, totalOrder:0, totalPaid:0, totalDiscounts:0, totalAmountDue:2999};
        getApplicationStateMock.mockReturnValue(initialDataMock.application_state);
        getTotalsMock.mockReturnValue(total);
    });

    test('testing onRequireOrderData with requirements', async () => {
        const dataPayload = await onRequireOrderData(['customer', 'items', 'billing_address', 'shipping_address', 'shipping_options', 'totals']);
        expect(dataPayload).toStrictEqual({
            customer: {
                first_name: 'John',
                last_name: 'Doe',
                email_address: 'john.doe@boldcommerce.com',
            },
            shipping_address: initialDataMock.application_state.addresses.shipping,
            shipping_options: [{
                label: 'USPS ground carrier',
                amount: 19.99,
                id: 'shipping_id_1',
                is_selected: true
            }],
            billing_address: initialDataMock.application_state.addresses.billing,
            totals: {
                order_total: 0,
                order_balance: 2999,
                shipping_total: 19.99,
                discounts_total: 0,
                fees_total: 0,
                taxes_total: 0
            },
            items: [{
                amount: 20000,
                label: '[Sample] Canvas Laundry Cart'
            }]
        });
    });

    test('remembers the order total the wallet is shown, for the check before payment', async () => {
        resetWalletOrderTotal();
        getTotalsMock.mockReturnValue({totalSubtotal: 2999, totalFees: 0, totalTaxes: 0, totalAdditionalFees: 0, totalOrder: 3499, totalPaid: 0, totalDiscounts: 0, totalAmountDue: 3499});

        await onRequireOrderData(['totals']);

        expect(getWalletOrderTotalShown()).toBe(3499);
    });

    test('leaves the remembered total alone when totals are not asked for', async () => {
        setWalletOrderTotalShown(1234);

        await onRequireOrderData(['customer']);

        expect(getWalletOrderTotalShown()).toBe(1234);
    });

    test('recording a fresh amount clears the stale marker', async () => {
        setWalletOrderTotalShown(1234);
        markWalletOrderTotalStale();
        expect(isWalletOrderTotalStale()).toBe(true);

        await onRequireOrderData(['totals']);

        expect(isWalletOrderTotalStale()).toBe(false);
    });

    test('with nothing recorded, a page change leaves it "never recorded" rather than stale', () => {
        resetWalletOrderTotal();
        markWalletOrderTotalStale();
        expect(isWalletOrderTotalStale()).toBe(false);
        expect(getWalletOrderTotalShown()).toBeUndefined();
    });

    test('the sheet gets the shipping options in checkout\'s order: pickup last', async () => {
        const lines = [
            {id: 'p', description: 'Pickup – Free', amount: 0, code: 'PICKUP'},
            {id: 'c', description: 'Courier', amount: 25, code: 'COURIER-FLAT-FEE'},
        ];
        getApplicationStateMock.mockReturnValue({...initialDataMock.application_state, shipping: {...initialDataMock.application_state.shipping, selected_shipping: lines[1], available_shipping_lines: lines}});
        const dataPayload = await onRequireOrderData(['shipping_options']);
        expect(dataPayload.shipping_options?.map(option => option.id)).toEqual(['c', 'p']);
    });

    test('it records the line it told the sheet was selected, not the first line offered', async () => {
        const lines = [
            {id: 'c1', description: 'Courier', amount: 25, code: 'COURIER-FLAT-FEE'},
            {id: 'c2', description: 'Express', amount: 40, code: 'COURIER-EXPRESS'},
            {id: 'p', description: 'Pickup – Free', amount: 0, code: 'PICKUP'},
        ];
        forgetShippingChoice();
        // the second line is the selected one; the first offered line is a different one
        getApplicationStateMock.mockReturnValue({...initialDataMock.application_state, shipping: {...initialDataMock.application_state.shipping, selected_shipping: lines[1], available_shipping_lines: lines}});
        await onRequireOrderData(['shipping_options']);

        // the option the sheet shows is not a tap, another one is
        rememberWalletShippingTap(lines[1]);
        expect(getRememberedShippingCode()).toBe('');
        rememberWalletShippingTap(lines[0]);
        expect(getRememberedShippingCode()).toBe('COURIER-FLAT-FEE');
        forgetShippingChoice();
    });
});
