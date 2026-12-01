import {Constants} from 'src/constants';

const ADDRESS_INPUT_FIELDS: Array<string> = [
    Constants.ADDRESS_FIRST_NAME, Constants.ADDRESS_LAST_NAME, Constants.ADDRESS_BUSINESS, Constants.ADDRESS_ADDRESS_1,
    Constants.ADDRESS_ADDRESS_2, Constants.ADDRESS_CITY, Constants.ADDRESS_COUNTRY, Constants.ADDRESS_COUNTRY_CODE,
    Constants.ADDRESS_PROVINCE, Constants.ADDRESS_PROVINCE_CODE, Constants.ADDRESS_POSTAL_CODE, Constants.ADDRESS_PHONE,
];

export function isAddressInputField(field?: string): boolean {
    return !!field && ADDRESS_INPUT_FIELDS.includes(field);
}

// An error about the address as a whole (Bold's address override uses field 'address'), not one of the inputs.
export function isAddressLevelError(error: {field?: string, type?: string}): boolean {
    return !isAddressInputField(error.field) && (error.field === 'address' || error.type === 'address');
}
