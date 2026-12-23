import {useDispatch} from 'react-redux';
import {rememberShippingChoice} from 'src/utils/shippingLineChoice';
import {IShippingLinesHookProps} from 'src/types';
import {useGetAvailableShippingLines, useGetSelectShippingLine} from 'src/hooks';
import {useCallback} from 'react';
import {actionSetLoaderAndDisableButton, actionSetSelectedShippingLine} from 'src/action';
import {useDebouncedShippingLines, useGetCurrencyInformation} from 'src/hooks';
import {getTerm} from 'src/utils';
import {markShippingLinePickPending} from 'src/library/postShippingLines';
import {Constants} from 'src/constants';
import {IShippingLine} from '@boldcommerce/checkout-frontend-library';
import {useGetValidVariable} from './useGetValidVariable';

export function useGetShippingLinesData(): IShippingLinesHookProps {
    const dispatch = useDispatch();
    const {formattedPrice} = useGetCurrencyInformation();
    const shippingAddressValid = useGetValidVariable('shippingAddress');
    const shippingLines: Array<IShippingLine> = useGetAvailableShippingLines();
    const selectedLine: IShippingLine = useGetSelectShippingLine();
    const shippingLinesLength = shippingLines.length;
    const useShippingLineCode = !shippingLines.find(line => !line.code);

    const noShippingAreaText = getTerm('no_shipping_available', Constants.SHIPPING_METHOD_INFO);

    const debounceApiCall = useDebouncedShippingLines();
    const handleChange = useCallback(e => {
        const value = e.target.value;
        const shippingLine = shippingLines.find(o => useShippingLineCode ? o.code === value : o.id === value);
        if (shippingLine) {
            dispatch(actionSetLoaderAndDisableButton('shippingPageButton', true));
            // a click in the list is the shopper's choice: remember it by code for when the lines change
            rememberShippingChoice(shippingLine);
            dispatch(actionSetSelectedShippingLine(shippingLine));
            markShippingLinePickPending();
            dispatch(debounceApiCall);
        }

    }, [shippingLines, useShippingLineCode]);

    return {shippingLines, selectedLine, noShippingAreaText, shippingLinesLength, handleChange, formattedPrice, shippingAddressValid, useShippingLineCode};
}
