import {Dispatch} from 'redux';
import {IShippingLine} from '@boldcommerce/checkout-frontend-library';
import {IOrderInitialization} from 'src/types';
import {pickShippingLine} from 'src/utils/shippingLineChoice';
import {getShippingFromLib} from 'src/library/applicationState';
import {actionSetAppStateValid, actionSetSelectedShippingLine} from 'src/action';
import {postShippingLines} from 'src/library/postShippingLines';

export function setDefaultShippingLine(dispatch: Dispatch, getState: () => IOrderInitialization): void {

    dispatch(getShippingFromLib);
    const shippingLines = getState().data.application_state.shipping.available_shipping_lines;
    const selectedLine = getState().data.application_state.shipping.selected_shipping;

    if (shippingLines && shippingLines.length > 0) {
        // the shopper's own choice when offered, else Bold's line unless it is pickup or the custom quote, else the first line
        dispatch(actionSetSelectedShippingLine(pickShippingLine(selectedLine, shippingLines) as IShippingLine));
        dispatch(postShippingLines);
        dispatch(actionSetAppStateValid('updatedShippingAddress', false));
    }
}
