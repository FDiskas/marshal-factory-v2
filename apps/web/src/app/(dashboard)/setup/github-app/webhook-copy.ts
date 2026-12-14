/** The button's name, which every sentence that tells the owner to press it repeats. A plain module, so the server page can call it. */
export const webhookButton = (secretStored: boolean) => (secretStored ? "Rotate the webhook secret" : "Configure webhook");
