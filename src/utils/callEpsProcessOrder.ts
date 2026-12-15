import {sendEvents} from 'src/analytics';
import {actionAddError, actionClearErrors, actionShowHideOverlayContent} from 'src/action';
import {displayOrderProcessingScreen, processOrder, validateAddressesBeforeOrder, validateLifeFields, verifyShippingBeforePayment} from 'src/library';
import {IAddressGuardResult} from 'src/library/validateAddressesBeforeOrder';
import {IShippingCheckResult} from 'src/library/verifyShippingBeforePayment';
import {HistoryLocationState} from 'react-router';
import {Dispatch} from 'redux';
import {IOrderInitialization, ITokenizePayload, ITotals} from 'src/types';
import {
    baseReturnObject,
    FetchError,
    IApiErrorResponse,
    ILifeField
} from '@boldcommerce/checkout-frontend-library';
import {errorSeverities, errorTypes} from 'src/constants';
import {isOnlyFlashError} from 'src/utils/isOnlyFlashError';
import {retrieveErrorFromResponse} from 'src/utils/retrieveErrorFromResponse';

export const SHIPPING_CHANGED_MESSAGE = 'The order total changed while your payment was being confirmed. Please review your order and try again.';

let addressGuardRunning = false;

export function callEpsProcessOrder(history: HistoryLocationState, initialTotals: ITotals, requiredLifeFields: Array<ILifeField>, thankYouPageLifeFields?: Array<ILifeField>, clientSecretToken?: string) {
    return async function callEpsProcessOrderThunk(dispatch: Dispatch, getState: () => IOrderInitialization): Promise<void> {
        // Enter in a field or a double click while the addresses are being checked must not start a second order
        if (addressGuardRunning) {
            return;
        }
        let totals = initialTotals;
        sendEvents('Clicked continue to complete order button', {'category': 'Checkout'});
        let state = getState();
        let appState = state.data.application_state;
        dispatch(actionClearErrors());
        if (state.appSetting.epsBoldPayment?.clearErrors) {
            state.appSetting.epsBoldPayment.clearErrors();
        }
        dispatch(validateLifeFields(requiredLifeFields, thankYouPageLifeFields));
        dispatch(displayOrderProcessingScreen);
        // an address edited since Bold last accepted it (e.g. its field never blurred) is validated before paying,
        // then the shipping line and totals are read from Bold again: the lock holds across both waits
        addressGuardRunning = true;
        let guard: IAddressGuardResult;
        let shippingCheck: IShippingCheckResult = {ok: false};
        try {
            guard = await dispatch(validateAddressesBeforeOrder);
            if (guard.ok) {
                shippingCheck = await dispatch(verifyShippingBeforePayment());
            }
        } catch (e) {
            // hide the processing screen (inverted); a fatal error screen the failing call just showed must stay
            if (getState().overlay?.inverted) {
                dispatch(actionShowHideOverlayContent(false));
            }
            addressGuardRunning = false;
            throw e;
        }
        if (!guard.ok || !shippingCheck.ok || !shippingCheck.totals) {
            addressGuardRunning = false;
            dispatch(actionShowHideOverlayContent(false));
            return;
        }
        // the lock holds on until the card step has settled, so Enter or a second click can't start a second one
        let cardStepRunning = false;
        try {
            state = getState();
            appState = state.data.application_state;
            if (clientSecretToken) {
                // Second pass after a bank verification step: the first pass already put the payment on the order, so the
                // balance read now says nothing is due. The card step is completed with the first pass's totals; the order
                // total Bold holds must not have moved since then.
                if (shippingCheck.totals.totalOrder !== initialTotals.totalOrder) {
                    dispatch(actionAddError({
                        message: SHIPPING_CHANGED_MESSAGE,
                        type: errorTypes.shipping_line,
                        field: '',
                        severity: errorSeverities.validation,
                        sub_type: '',
                        address_type: '',
                    }));
                    dispatch(actionShowHideOverlayContent(false));
                    return;
                }
            } else {
                // pay what Bold holds now, not what the page showed when the button was clicked
                totals = shippingCheck.totals;
            }
            if (!clientSecretToken && totals.totalAmountDue <= 0) {
                dispatch(processOrder(history, totals, requiredLifeFields, thankYouPageLifeFields));
            } else {
                if (state.appSetting.epsBoldPayment) {
                    const requirements = state.appSetting.epsBoldPayment.getDataRequirements();
                    const dataPayload: ITokenizePayload = {};
                    requirements.forEach(rq => {
                        switch (rq) {
                            case 'customer':
                                dataPayload[rq] = {
                                    first_name: appState.customer.first_name,
                                    last_name: appState.customer.last_name,
                                    email_address: appState.customer.email_address,
                                };
                                break;
                            case 'billing_address':
                                dataPayload[rq] = appState.addresses.billing;
                                break;
                            case 'shipping_address':
                                dataPayload[rq] = appState.addresses.shipping;
                                break;
                            case 'totals':
                                dataPayload[rq] = {
                                    order_total: totals.totalOrder,
                                    order_balance: totals.totalAmountDue,
                                    shipping_total: appState.shipping.selected_shipping.amount,
                                    discounts_total: totals.totalDiscounts,
                                    fees_total: totals.totalFees,
                                    taxes_total: totals.totalTaxes,
                                };
                                break;
                            case 'client_secret_token':
                                dataPayload[rq] = clientSecretToken;
                                break;
                        }
                    });

                    const tokenizing = state.appSetting.epsBoldPayment.tokenize(dataPayload);
                    cardStepRunning = true;
                    tokenizing.then(() => {
                        // free for the next pass (a 202 step starts one from processOrder) before processing starts
                        addressGuardRunning = false;
                        dispatch(processOrder(history, totals, requiredLifeFields, thankYouPageLifeFields));
                    }).catch((e) => {
                        addressGuardRunning = false;
                        const response = {...baseReturnObject};
                        response.error = e instanceof Error ? new FetchError(1, e.message) : (typeof e === 'string' ? new FetchError(1, e) : null);
                        const error = retrieveErrorFromResponse(response) as IApiErrorResponse;
                        if (isOnlyFlashError([error])) {
                            dispatch(actionAddError(error));
                        }
                        dispatch(actionShowHideOverlayContent(false));
                    });
                }
            }
        } finally {
            if (!cardStepRunning) {
                addressGuardRunning = false;
            }
        }
    };
}
