import {Dispatch} from 'redux';
import {IOrderInitialization} from 'src/types';
import {
    IApiSubrequestSuccessResponse,
    IApiBatchResponse,
    IApiReturnObject,
} from '@boldcommerce/checkout-frontend-library';
import {handleErrorIfNeeded} from 'src/utils';
import {Constants, errorSeverities, errorTypes} from 'src/constants';
import {actionAddError} from 'src/action';
import {getUpdatedApplicationState, handleBatchSuccess} from 'src/library';

type IRawSubrequestError = {message?: string, error_message?: string, details?: {error_message?: string}, field?: string, type?: string, severity?: string, sub_type?: string};

// A failed address post inside a batch: attach its errors to that address type so they show on the form
// (Bold's address override answers 422 with field 'address'). Billing posts show on shipping when there is no billing form.
function addAddressSubrequestErrors(dispatch: Dispatch, getState: () => IOrderInitialization, response: IApiReturnObject): void {
    const batchResponse = response.response as IApiBatchResponse | undefined;
    (batchResponse?.data ?? []).forEach((subRequest) => {
        const {endpoint, status_code: statusCode} = subRequest as {endpoint?: string, status_code?: number};
        const match = /\/addresses\/(shipping|billing)$/.exec(endpoint ?? '');
        const errors = (subRequest as {errors?: Array<IRawSubrequestError>}).errors;
        if (!match || !statusCode || statusCode < 400 || !Array.isArray(errors)) {
            return;
        }
        const sameBilling = getState().appSetting.billingType === Constants.SHIPPING_SAME;
        const addressType = match[1] === 'billing' && !sameBilling ? Constants.BILLING : Constants.SHIPPING;
        errors.forEach((e) => {
            const message = e.message || e.error_message || e.details?.error_message || '';
            if (!message) {
                return;
            }
            dispatch(actionAddError({
                message,
                type: e.type || errorTypes.address,
                field: e.field || '',
                severity: e.severity || errorSeverities.validation,
                sub_type: e.sub_type || '',
                address_type: addressType,
            }));
        });
    });
}

export async function validateBatchResponse(dispatch: Dispatch, getState: () => IOrderInitialization, response: IApiReturnObject): Promise<void> {

    if (!response.success) {
        addAddressSubrequestErrors(dispatch, getState, response);
        const batchResponse : IApiBatchResponse = response.response as IApiBatchResponse;
        handleErrorIfNeeded(response, dispatch, getState);
        if (batchResponse && batchResponse.data) {
            batchResponse.data.forEach((subRequest) => {
                if (subRequest.status_code === 200) {
                    handleBatchSuccess(dispatch, getState, subRequest as IApiSubrequestSuccessResponse);
                }
            });
        }
    } else {
        const batchResponse : IApiBatchResponse = response.response as IApiBatchResponse;
        batchResponse.data.forEach( (subRequest) => {
            handleBatchSuccess(dispatch, getState, subRequest as IApiSubrequestSuccessResponse);
        });
    }
    dispatch(getUpdatedApplicationState);

}
