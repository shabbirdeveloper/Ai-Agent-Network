import { startTransition, type SubmitEvent } from 'react';

/**
 * Submits a form to its action without React clearing the fields afterwards, so that a refused
 * form keeps what the person chose.
 */
export const submitKeepingValues =
  (action: (form: FormData) => void) => (event: SubmitEvent<HTMLFormElement>) => {
    event.preventDefault();
    const data = new FormData(event.currentTarget, event.nativeEvent.submitter);
    startTransition(() => {
      action(data);
    });
  };
