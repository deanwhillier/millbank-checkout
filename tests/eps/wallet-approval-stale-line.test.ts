import {mocked} from 'jest-mock';
import {
    baseReturnObject,
    getRefreshedApplicationState,
    getShippingLines,
    IShippingLine,
    walletPayOnApprove,
} from '@boldcommerce/checkout-frontend-library';
import {onApprovePaymentOrder} from 'src/eps';
import {getShippingFromLib, processOrder, SHIPPING_NOT_READY_MESSAGE} from 'src/library';
import {actionAddError} from 'src/action';
import {stateMock} from 'src/mocks';
import {IOrderInitialization} from 'src/types';

// the real approval check (requireShippingBeforeApproval + verifyShippingBeforePayment) behind onApprovePaymentOrder
jest.mock('@boldcommerce/checkout-frontend-library/lib/order');
jest.mock('@boldcommerce/checkout-frontend-library/lib/shipping');
jest.mock('@boldcommerce/checkout-frontend-library/lib/state');
jest.mock('@boldcommerce/checkout-frontend-library/lib/walletPay/walletPayOnApprove');
jest.mock('src/library/applicationState');
jest.mock('src/library/postShippingLines');
jest.mock('src/library/displayOrderProcessingScreen');
jest.mock('src/library/processOrder');
jest.mock('src/action/appAction');

const getRefreshedApplicationStateMock = mocked(getRefreshedApplicationState, true);
const getShippingLinesMock = mocked(getShippingLines, true);
const walletPayOnApproveMock = mocked(walletPayOnApprove, true);
const processOrderMock = mocked(processOrder, true);
const actionAddErrorMock = mocked(actionAddError, true);
const getShippingFromLibMock = mocked(getShippingFromLib, true);

const ok = {...baseReturnObject, success: true};
const courier: IShippingLine = {id: 'courier', description: 'Courier', amount: 2500, code: 'COURIER-FLAT-FEE'};
const pickup: IShippingLine = {id: 'pickup', description: 'Pickup', amount: 0, code: 'PICKUP'};
const quote: IShippingLine = {id: 'quote', description: 'Quote', amount: 0, code: 'CUSTOM-QUOTE'};

describe('wallet approval with the options for the full address', () => {
    let state: IOrderInitialization;
    let boldSelected: IShippingLine;
    let boldAvailable: Array<IShippingLine>;
    const dispatch = jest.fn();
    const history = jest.fn();

    const makeState = (): IOrderInitialization => ({
        ...stateMock,
        appSetting: {...stateMock.appSetting, epsBoldPayment: null},
        isLoading: {...stateMock.isLoading},
        data: {
            ...stateMock.data,
            initial_data: {...stateMock.data.initial_data, requires_shipping: true},
            application_state: {
                ...stateMock.data.application_state,
                order_total: 3000, payments: [], taxes: [], line_items: [], discounts: [],
                shipping: {...stateMock.data.application_state.shipping, selected_shipping: boldSelected, available_shipping_lines: boldAvailable},
            },
        },
    });

    beforeEach(() => {
        jest.resetAllMocks();
        boldSelected = quote;
        boldAvailable = [courier, pickup];
        state = makeState();
        getRefreshedApplicationStateMock.mockResolvedValue(ok);
        getShippingLinesMock.mockResolvedValue(ok);
        walletPayOnApproveMock.mockResolvedValue(ok);
        actionAddErrorMock.mockImplementation(((error: unknown) => ({type: 'add-error', error})) as never);
        processOrderMock.mockReturnValue('process' as never);
        // thunks run against the store; the mocked getShippingFromLib copies what Bold holds into it
        dispatch.mockImplementation(async (action: unknown) => {
            if (action === getShippingFromLibMock) {
                state = {...makeState(), appSetting: state.appSetting, isLoading: state.isLoading};
            } else if (typeof action === 'function') {
                return action(dispatch, () => state);
            }
            return undefined;
        });
    });

    const approve = () => onApprovePaymentOrder(dispatch, history as never, 'ppcp', {payment_id: '1'}, {data: '1'});

    test('the line selected for the partial address is missing from the full-address list: approval throws and nothing is processed', async () => {
        await expect(approve()).rejects.toThrow('Shipping is not on the order');
        expect(getShippingLinesMock).toHaveBeenCalledTimes(1);
        expect(processOrderMock).not.toHaveBeenCalled();
        expect(actionAddErrorMock).toHaveBeenCalledWith(expect.objectContaining({message: SHIPPING_NOT_READY_MESSAGE}));
    });

    test('the same line at a new price: approval throws and nothing is processed', async () => {
        boldSelected = courier;
        boldAvailable = [{...courier, amount: 4000}, pickup];
        await expect(approve()).rejects.toThrow('Shipping is not on the order');
        expect(processOrderMock).not.toHaveBeenCalled();
    });

    test('the same line at the same price is processed', async () => {
        boldSelected = courier;
        boldAvailable = [{...courier}, pickup];
        await approve();
        expect(processOrderMock).toHaveBeenCalledTimes(1);
    });

    test('a failed fetch of the options: approval throws, the error is shown and nothing is processed', async () => {
        boldSelected = courier;
        getShippingLinesMock.mockResolvedValue({...baseReturnObject, success: false});
        await expect(approve()).rejects.toThrow('Unable to fetch the shipping options');
        expect(getRefreshedApplicationStateMock).not.toHaveBeenCalled();
        expect(actionAddErrorMock).toHaveBeenCalledWith(expect.objectContaining({message: SHIPPING_NOT_READY_MESSAGE}));
        expect(processOrderMock).not.toHaveBeenCalled();
    });
});
