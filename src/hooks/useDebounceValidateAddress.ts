import {useDebouncedCallback} from 'use-debounce';
import {validateAddressOnTrigger} from 'src/library';
import {useDispatch} from 'react-redux';
import {debounceConstants} from 'src/constants';

/**
 * Returns the trigger the address inputs call on blur, on select change, after autocomplete and after an autofill
 * burst. A short debounce coalesces triggers that arrive together; the completeness and unchanged checks live in
 * validateAddressOnTrigger.
 */
export function useDebouncedValidateAddress(type: string): () => void {
    const dispatch = useDispatch();

    const debouncedValidate = useDebouncedCallback(() => {
        dispatch(validateAddressOnTrigger(type));
    }, debounceConstants.SHORTER_DEBOUNCE_TIME);

    return debouncedValidate as unknown as () => void;
}
