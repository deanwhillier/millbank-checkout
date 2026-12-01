import {apiErrors, httpStatusCode, IApiErrorResponse, IApiReturnObject} from '@boldcommerce/checkout-frontend-library';
import {Dispatch} from 'redux';
import {IError, IOrderInitialization} from 'src/types';
import {
    displayFatalErrorFromTranslation,
    getCheckoutUrl,
    getHook,
    setApplicationStateMetaDataFromResponse,
    isOnlyFlashError,
    retrieveErrorFromResponse,
    displayDefaultFlashError,
    setMetadata,
    getAddressType,
} from 'src/utils';
import {actionAddError, actionShowHideOverlayContent} from 'src/action';
import {HistoryLocationState} from 'react-router';
import {Constants} from 'src/constants';
import {getThankYouUrl, notifyOrderComplete} from 'src/library';

export function handleErrorIfNeeded(response: IApiReturnObject, dispatch: Dispatch, getState: () => IOrderInitialization, addressType = ''): void {
    const error = response.error;
    setApplicationStateMetaDataFromResponse(response);

    const state = getState();
    if(error){
        switch (error.status) {
            case httpStatusCode.INTERNAL_SERVER_ERROR:
            case httpStatusCode.NOT_IMPLEMENTED:
            case apiErrors.noCsrf.status:
            case apiErrors.noAppState.status:
            case apiErrors.emptyAppState.status:
            case apiErrors.noResData.status:
            case apiErrors.emptyResData.status: {
                displayFatalErrorFromTranslation(state, dispatch);
                const fatalError = new Error(`Got ${error.status} from the API.`);
                fatalError.name = 'FatalError';
                throw fatalError;
            }
            case apiErrors.general.status:
            case apiErrors.errorsInResponse.status:
            case apiErrors.emptyFieldInResponse.status:
            case apiErrors.emptyKeysToCheck.status:
            case apiErrors.noFieldInResponse.status: {
                const error = retrieveErrorFromResponse(response) as IApiErrorResponse;
                if (error && isOnlyFlashError([error])) {
                    dispatch(actionAddError(error));
                }
                break;
            }
            case httpStatusCode.UNAUTHORIZED: {
                const errors = retrieveErrorFromResponse(response);
                if (errors && Array.isArray(errors)) {
                    errors.forEach(e => {
                        let message;
                        switch (e.message) {
                            case 'Expired JWT': {
                                const history: HistoryLocationState = getHook('history');
                                history.replace(getCheckoutUrl(Constants.SESSION_EXPIRED_ROUTE));
                                dispatch(actionShowHideOverlayContent(false));
                                message = 'Session Expired';
                                break;
                            }
                            default: {
                                displayFatalErrorFromTranslation(state, dispatch);
                                message = 'Session Issues';
                            }
                        }
                        const sessionError = new Error(message);
                        sessionError.name = 'SessionError';
                        throw sessionError;
                    });
                }
                break;
            }
            case httpStatusCode.UNPROCESSABLE_ENTITY: {
                const errors = retrieveErrorFromResponse(response);
                if (errors && Array.isArray(errors)) {
                    errors.forEach(e => {
                        const error: IError = Object.assign(e , {address_type: getAddressType(addressType, e)});
                        if (error.field === 'is_processed') {
                            // already on thank_you (e.g. a fraud-tool patch answered is_processed): nothing to do, and
                            // notifying here could chain a failed call into a reload on every load
                            const onThankYou = window.location.pathname.split('/').filter(Boolean).pop() === Constants.THANK_YOU_ROUTE;
                            if (!onThankYou) {
                                const history: HistoryLocationState = getHook('history');
                                const publicOrderId = state.data.public_order_id;
                                history.replace(getThankYouUrl(publicOrderId));
                                notifyOrderComplete(publicOrderId);
                            }
                        } else {
                            if (error.message === 'There are insufficient payments to cover this order') {
                                // Error message for empty CC details, temporary fix until CHK-7079 is resolved
                                // clearing error properties to display the message as is in the frontend
                                error.message= 'Payment failed. Please try again or select a different payment method in the "Pay With" section.';
                                error.field = '';
                                error.severity = '';
                                error.type = '';
                                error.sub_type = '';
                            }
                            // the same message may already be in the store, attached to an address by the batch handler
                            const alreadyShown = (getState().errors ?? []).some(existing => existing.message === error.message && !!existing.address_type);
                            if (!alreadyShown) {
                                dispatch(actionAddError(error));
                            }
                        }
                    });
                }
                break;
            }
            case httpStatusCode.BAD_REQUEST:
            case httpStatusCode.FORBIDDEN:
            case httpStatusCode.NOT_FOUND:
            case httpStatusCode.METHOD_NOT_ALLOWED:
            case httpStatusCode.REQUEST_TIMEOUT:
            case httpStatusCode.TOO_MANY_REQUEST:
            case httpStatusCode.SERVICE_UNAVAILABLE:
            case httpStatusCode.GATEWAY_TIMEOUT:
            case httpStatusCode.ORDER_LOCKED:
            case httpStatusCode.ORDER_TIMEOUT_LOCK:{
                displayDefaultFlashError(dispatch);
                break;
            }
            default:
                setMetadata('lib_api_return_object', response as unknown as {[key: string]: unknown});
                error.name = 'UnknownFetchError';
                displayFatalErrorFromTranslation(state, dispatch);
                throw error;

        }
    }
}
