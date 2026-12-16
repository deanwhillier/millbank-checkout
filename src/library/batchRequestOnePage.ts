import {Dispatch} from 'redux';
import {IOrderInitialization} from 'src/types';
import {
    batchRequest,
    getBillingAddress,
    getShippingAddress,
    IApiBatchResponse,
    IBatchableRequest
} from '@boldcommerce/checkout-frontend-library';
import {Constants} from 'src/constants';
import {markAddressPosted, markShippingLinesFetched} from 'src/utils';
import {
    getPayloadForPostBillingAddress,
    getPayloadForPostShippingAddress,
    getPayloadForGetShippingLines,
    getPayloadForGenerateTaxes,
    validateBatchResponse,
} from 'src/library';
import {actionSetAppStateValid, actionSetButtonDisable, actionSetLoader} from 'src/action';

export function batchRequestOnePage(batchPostShippingAddress: boolean, batchPostBillingAddress: boolean, digitalProductOnly: boolean) {
    return async function batchRequestOnePageThunk(dispatch: Dispatch, getState: () => IOrderInitialization): Promise<void> {
        const batch : Array<IBatchableRequest> = [];
        // the address the lines are fetched for
        const shippingAtRequest = {...getState().data.application_state.addresses.shipping};
        let hasShippingRequest = false;

        //post shipping address
        const postShippingPayload = getPayloadForPostShippingAddress(dispatch, getState);
        let postedShipping: IBatchableRequest | null = null;
        let postedBilling: IBatchableRequest | null = null;
        if (batchPostShippingAddress && postShippingPayload) {
            batch.push(postShippingPayload);
            postedShipping = postShippingPayload;
            hasShippingRequest = true;
        }

        if (hasShippingRequest) {
            dispatch(actionSetLoader('shippingLines', true));
        }

        //post billing address
        const postBillingPayload = getPayloadForPostBillingAddress(dispatch, getState);
        if (batchPostBillingAddress && postBillingPayload) {
            batch.push(postBillingPayload);
            postedBilling = postBillingPayload;
        }

        //get shipping lines and set default shipping line
        const getShippingLinesPayload = getPayloadForGetShippingLines(hasShippingRequest, getState);
        if (getShippingLinesPayload) {
            batch.push(getShippingLinesPayload);
        }

        //generate taxes
        const generateTaxesPayload = getPayloadForGenerateTaxes(hasShippingRequest);
        if (generateTaxesPayload) {
            batch.push(generateTaxesPayload);
        }

        if (batch.length > 0) {
            await batchRequest(batch).then( async (response) => {
                // remember what Bold accepted, and its copy right after: Bold may normalize the address it stores
                const subRequests = (response.response as IApiBatchResponse | undefined)?.data ?? [];
                const accepted = (endpoint: string) => subRequests.some(sub => (sub as {endpoint?: string}).endpoint === endpoint && sub.status_code >= 200 && sub.status_code < 300);
                if (postedShipping && accepted('/addresses/shipping')) {
                    markAddressPosted(Constants.SHIPPING, postedShipping.payload as never, getShippingAddress());
                }
                if (postedBilling && accepted('/addresses/billing')) {
                    markAddressPosted(Constants.BILLING, postedBilling.payload as never, getBillingAddress());
                }
                if (hasShippingRequest && accepted('/shipping_lines')) {
                    markShippingLinesFetched(shippingAtRequest);
                }
                await (validateBatchResponse(dispatch, getState, response)).then(() => {
                    if(hasShippingRequest){
                        dispatch(actionSetAppStateValid('taxesGenerated', true));
                    }
                    if (!digitalProductOnly) {
                        dispatch(actionSetButtonDisable('shippingPageButton', false));
                        dispatch(actionSetAppStateValid('shippingLine', true));
                        dispatch(actionSetLoader('shippingLines', false));
                    }
                });
            });
        }
    };
}
