import {mocked} from 'jest-mock';
import {Dispatch} from 'redux';
import {IShippingLine} from '@boldcommerce/checkout-frontend-library';
import {actionSetSelectedShippingLine} from 'src/action/appAction';
import {postShippingLines, setDefaultShippingLine} from 'src/library';
import {stateMock} from 'src/mocks';
import {IOrderInitialization} from 'src/types';
import {forgetShippingChoice, getRememberedShippingCode, rememberShippingChoice} from 'src/utils/shippingLineChoice';
import {CUSTOM_QUOTE_SHIPPING_CODE, PICKUP_SHIPPING_CODE} from 'src/constants';

jest.mock('src/action/appAction');
const actionSetSelectedShippingLineMock = mocked(actionSetSelectedShippingLine, true);

const courier: IShippingLine = {id: 'c1', description: 'Courier', amount: 25, code: 'COURIER-FLAT-FEE'};
const express: IShippingLine = {id: 'e1', description: 'Express', amount: 40, code: 'COURIER-QUOTE|7|EXP'};
const customQuote: IShippingLine = {id: 'q1', description: 'Request a custom shipping quote', amount: 0, code: CUSTOM_QUOTE_SHIPPING_CODE};
const pickup: IShippingLine = {id: 'p1', description: 'Pickup – Free', amount: 0, code: PICKUP_SHIPPING_CODE};

describe('setDefaultShippingLine with a remembered choice', () => {
    let dispatch: Dispatch;
    let state: IOrderInitialization;
    const getState = () => state;
    const withLines = (selected: IShippingLine, available: Array<IShippingLine>): IOrderInitialization => ({
        ...stateMock,
        data: {
            ...stateMock.data,
            application_state: {...stateMock.data.application_state, shipping: {...stateMock.data.application_state.shipping, selected_shipping: selected, available_shipping_lines: available}},
        },
    });
    const selectedAfter = () => actionSetSelectedShippingLineMock.mock.calls[0][0];

    beforeEach(() => {
        jest.resetAllMocks();
        forgetShippingChoice();
        dispatch = jest.fn();
    });

    test('after the lines change (address change) the line with the remembered code is selected again', () => {
        rememberShippingChoice(express);
        state = withLines(courier, [courier, {...express, id: 'e9'}, pickup]);
        setDefaultShippingLine(dispatch, getState);
        expect(selectedAfter()).toEqual({...express, id: 'e9'});
        expect(dispatch).toHaveBeenCalledWith(postShippingLines);
    });

    test('when the remembered code is gone, Bold\'s delivery line stays, else the first line', () => {
        rememberShippingChoice(express);
        state = withLines(courier, [courier, pickup]);
        setDefaultShippingLine(dispatch, getState);
        expect(selectedAfter()).toBe(state.data.application_state.shipping.available_shipping_lines[0]);

        actionSetSelectedShippingLineMock.mockClear();
        state = withLines(pickup, [courier, pickup]);
        setDefaultShippingLine(dispatch, getState);
        expect(selectedAfter()).toBe(state.data.application_state.shipping.available_shipping_lines[0]);
    });

    test('pickup that Bold selected and the shopper did not choose is switched to the first line', () => {
        state = withLines(pickup, [courier, pickup]);
        setDefaultShippingLine(dispatch, getState);
        expect(selectedAfter()).toBe(state.data.application_state.shipping.available_shipping_lines[0]);
    });

    test('the custom quote that the shopper did not choose is switched to the first line', () => {
        state = withLines(customQuote, [courier, customQuote, pickup]);
        setDefaultShippingLine(dispatch, getState);
        expect(selectedAfter()).toBe(state.data.application_state.shipping.available_shipping_lines[0]);
    });

    test('pickup the shopper chose stays selected', () => {
        rememberShippingChoice(pickup);
        state = withLines(pickup, [courier, pickup]);
        setDefaultShippingLine(dispatch, getState);
        expect(selectedAfter()).toBe(state.data.application_state.shipping.available_shipping_lines[1]);
    });

    test('the automatic pick never sets the remembered code', () => {
        state = withLines(pickup, [courier, pickup]);
        setDefaultShippingLine(dispatch, getState);
        expect(getRememberedShippingCode()).toBe('');
    });
});
