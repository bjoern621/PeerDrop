import { useTranslation } from "react-i18next";
import { IconDeviceMobileShare as ShareMenuIcon } from "@tabler/icons-react";
import css from "./InstallHint.module.scss";
import CardHeading from "../CardHeading/CardHeading";
import Button from "../../Button/Button";
import { useInstallOffer } from "../../../hooks/useInstallOffer";
import { useIsTouchDevice } from "../../../hooks/useIsTouchDevice";
import useSettings from "../../../hooks/useSettings";
import { install } from "../../../services/AppInstall";
import { updateSettings } from "../../../services/SettingsStore";

/**
 * Offers to install PeerDrop as an app, which puts it into the share menu of other apps.
 * Shows on touch devices whose browser offers the install, once a file went through on this device.
 */
export default function InstallHint({
    transferred,
}: {
    /** A file transfer from or to this device has finished. */
    transferred: boolean;
}) {
    const { t } = useTranslation("dashboard");
    const offered = useInstallOffer();
    const touch = useIsTouchDevice();
    const { installHintDismissed } = useSettings();

    if (!offered || !touch || !transferred || installHintDismissed) {
        return null;
    }

    return (
        <section className={css.card} aria-labelledby="install-heading">
            <CardHeading
                id="install-heading"
                icon={ShareMenuIcon}
                tone="primary"
            >
                {t("install.title")}
            </CardHeading>
            <p className={css.text}>{t("install.text")}</p>
            <div className={css.actions}>
                <Button onClick={() => void install()}>
                    {t("install.install")}
                </Button>
                <Button
                    variant="outline"
                    color_scheme="neutral"
                    onClick={() =>
                        updateSettings({ installHintDismissed: true })
                    }
                >
                    {t("install.dismiss")}
                </Button>
            </div>
        </section>
    );
}
