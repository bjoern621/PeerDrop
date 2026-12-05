import { Dispatch, SetStateAction, useEffect, useState } from "react";
import { clearSharedItems, takeSharedItems } from "../services/ShareTarget";

/**
 * Returns the files that another app shared to the installed PeerDrop, held until `clear`.
 * Puts the shared text into an empty draft, through `setDraft`.
 */
export function useSharedFiles(setDraft: Dispatch<SetStateAction<string>>): {
    files: File[];
    clear: () => void;
} {
    const [files, setFiles] = useState<File[]>([]);

    useEffect(() => {
        void takeSharedItems().then(share => {
            if (!share) {
                return;
            }
            // StrictMode takes twice. The second take holds the files alone.
            setFiles(share.files);
            if (share.text !== "") {
                setDraft(draft => draft || share.text);
            }
        });
    }, [setDraft]);

    const clear = () => {
        setFiles([]);
        void clearSharedItems();
    };

    return { files, clear };
}
