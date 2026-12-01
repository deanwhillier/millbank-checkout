import {useAppSelector} from 'src/hooks/rootHooks';
import {getErrorTerm, getLanguageBlob, isAddressInputField} from 'src/utils';
import {Constants, errorFields, errorsTerms} from 'src/constants';
import {IErrorTerm} from 'src/types';
import {useGetSupportedLanguageData} from 'src/hooks';

export function useGetErrorByField(field: string, addressType = '', errorType = ''): string {
    const errors = useAppSelector((state) => state.errors);
    const error = errors.find(error => ((error.field === field || error.type === errorType) && error.address_type === addressType))
        // an address error that belongs to no input (e.g. field 'address') is shown under the street field, never dropped
        ?? (field === Constants.ADDRESS_ADDRESS_1 && addressType
            ? errors.find(error => error.address_type === addressType && !!error.field && !isAddressInputField(error.field))
            : undefined);
    const languageIso = useAppSelector((state) => state.appSetting.languageIso);
    const language = useGetSupportedLanguageData(languageIso);
    const blob = getLanguageBlob(language, Constants.LANGUAGE_BLOB_ERROR_TYPE) as string[][];

    if (!error) {
        return '';
    }
    
    if (
        errorFields.discounts === field &&
        (
            error.message?.includes('without a shipping address') ||
            error.message?.includes('without a shipping rate')
        )
    ) {
        return getErrorTerm('require_shipping_page', 'discount_code', blob);
    }

    const fieldTerms: IErrorTerm | undefined = errorsTerms.find(e =>
        e.type === error.type &&
        e.field === error.field &&
        e.severity === error.severity &&
        e.subType === error.sub_type
    );

    return fieldTerms ? getErrorTerm(fieldTerms.term, fieldTerms.section, blob) : error.message;
}
