import {
    ClipboardEvent,
    KeyboardEvent,
    MouseEvent,
    RefObject,
    useLayoutEffect,
    useRef,
    useState,
} from "react";
import { useTranslation } from "react-i18next";
import css from "./TextComposer.module.scss";
import {
    IconSend as SendIcon,
    IconArrowsDiagonal as ExpandIcon,
    IconArrowsDiagonalMinimize2 as CollapseIcon,
} from "@tabler/icons-react";
import { getTextSummary } from "../transferFormat";
import { useModalView } from "../../../hooks/useModalView";
import { useTimeout } from "../../../hooks/useTimeout";
import { useIsTouchDevice } from "../../../hooks/useIsTouchDevice";
import { PHONE_QUERY } from "../../../util/mediaQueries";
import {
    collectSelection,
    pasteSendsFiles,
} from "../../../util/shareSelection";
import { ShareSelection } from "../../../types/transfer/ShareSelection";
import Button from "../../Button/Button";
import IconButton from "../../IconButton/IconButton";
import Tooltip from "../../Tooltip/Tooltip";
import { cx } from "class-variance-authority";

const BIG_MAX_WIDTH = 840;
const BIG_MAX_HEIGHT = 600;
const GROW_MS = 200;

/** Space kept free below the large field: the phone shows the hint there. */
function bottomReserve(): number {
    return window.matchMedia(PHONE_QUERY).matches ? 120 : 16;
}

interface TextComposerProps {
    draft: string;
    onDraftChange: (draft: string) => void;
    /** Keeps the field locked until the recipient can receive. */
    disabled: boolean;
    /** Placeholder of the locked field, naming what unlocks it. */
    lockedHint: string;
    canSend: boolean;
    /** Share of the send pause already over, 0..1; null while sending is allowed. */
    pauseProgress: number | null;
    onSend: () => void;
    /** Sends the files and folders pasted into the field. The draft keeps its text. */
    onPasteSelection: (selection: ShareSelection) => void;
    /** The large field grows inside this element. */
    boundsRef: RefObject<HTMLElement | null>;
    /** The large field grows no further right than this element. */
    widthRef: RefObject<HTMLElement | null>;
}

interface Rect {
    left: number;
    top: number;
    width: number;
    height: number;
}

export default function TextComposer({
    draft,
    onDraftChange,
    disabled,
    lockedHint,
    canSend,
    pauseProgress,
    onSend,
    onPasteSelection,
    boundsRef,
    widthRef,
}: TextComposerProps) {
    const { t } = useTranslation("dashboard");
    const isTouchDevice = useIsTouchDevice();
    const fieldRef = useRef<HTMLDivElement>(null);
    const textareaRef = useRef<HTMLTextAreaElement>(null);
    const [overflowing, setOverflowing] = useState(false);
    const [big, setBig] = useState<{ from: Rect; to: Rect } | null>(null);
    const [grown, setGrown] = useState(false);
    const closeEnd = useTimeout();

    useLayoutEffect(() => {
        const textarea = textareaRef.current;
        if (textarea) {
            setOverflowing(textarea.scrollHeight > textarea.clientHeight + 1);
        }
    }, [draft]);

    const handleKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
        if (event.key === "Enter" && (event.ctrlKey || event.metaKey)) {
            event.preventDefault();
            if (canSend) {
                onSend();
                closeBig();
            }
        }
    };

    const handlePaste = (event: ClipboardEvent<HTMLTextAreaElement>) => {
        if (!pasteSendsFiles(event.clipboardData)) {
            return;
        }
        event.preventDefault();
        void collectSelection(event.clipboardData)
            .then(onPasteSelection)
            .catch((err: unknown) => {
                console.error("Failed to read pasted items:", err);
            });
        closeBig();
    };

    const openBig = () => {
        const field = fieldRef.current?.getBoundingClientRect();
        const bounds = boundsRef.current?.getBoundingClientRect();
        const right = widthRef.current?.getBoundingClientRect().right;
        if (!field || !bounds || right === undefined) {
            return;
        }
        const left = field.left - bounds.left;
        const top = field.top - bounds.top;
        closeEnd.clear();
        setBig({
            from: { left, top, width: field.width, height: field.height },
            to: {
                left,
                top,
                width: Math.min(BIG_MAX_WIDTH, right - field.left),
                height: Math.max(
                    field.height,
                    Math.min(
                        BIG_MAX_HEIGHT,
                        bounds.bottom - field.top,
                        window.innerHeight - field.top - bottomReserve()
                    )
                ),
            },
        });
        setGrown(false);
        requestAnimationFrame(() =>
            requestAnimationFrame(() => setGrown(true))
        );
    };

    const closeBig = () => {
        setGrown(false);
        closeEnd.set(() => setBig(null), GROW_MS);
    };
    const bigRef = useRef<HTMLDivElement>(null);
    useModalView(bigRef, closeBig, big !== null);

    const meta = draft.length === 0 ? "" : getTextSummary(draft, t);

    const sendButton = (
        <Tooltip content={t("composer.sendShortcut")} disabled={isTouchDevice}>
            <Button
                size="small"
                className={css.send}
                disabled={!canSend}
                aria-busy={pauseProgress !== null}
                onClick={() => {
                    onSend();
                    closeBig();
                }}
            >
                {pauseProgress !== null && (
                    <span
                        className={css.fill}
                        style={{ width: `${Math.round(pauseProgress * 100)}%` }}
                        aria-hidden
                    />
                )}
                <span className={css.sendContent}>
                    <SendIcon aria-hidden />
                    {t("composer.send")}
                </span>
            </Button>
        </Tooltip>
    );

    const rect = big && (grown ? big.to : big.from);

    return (
        <>
            <div ref={fieldRef} className={css.field}>
                <label htmlFor="text-draft" className={css.label}>
                    {t("composer.label")}
                </label>
                <div className={css.textBox} onMouseDown={focusFromFrame}>
                    <textarea
                        id="text-draft"
                        ref={textareaRef}
                        className={css.textarea}
                        value={draft}
                        onChange={event => onDraftChange(event.target.value)}
                        onKeyDown={handleKeyDown}
                        onPaste={handlePaste}
                        spellCheck={false}
                        wrap="off"
                        disabled={disabled}
                        placeholder={
                            disabled ? lockedHint : t("composer.placeholder")
                        }
                    />
                </div>
                <div
                    className={cx(css.fadeBottom, overflowing && css.visible)}
                    aria-hidden
                />
                <div className={css.bar}>
                    <span className={css.meta}>{meta}</span>
                    <IconButton
                        label={t("composer.expand")}
                        tooltip={isTouchDevice ? false : undefined}
                        size="m"
                        disabled={disabled}
                        onClick={openBig}
                    >
                        <ExpandIcon aria-hidden />
                    </IconButton>
                    {sendButton}
                </div>
            </div>

            {big && rect && (
                <div className={css.overlay}>
                    <div
                        ref={bigRef}
                        role="dialog"
                        aria-modal="true"
                        aria-label={t("composer.label")}
                        className={css.big}
                        style={rect}
                    >
                        <div
                            className={css.bigBody}
                            onMouseDown={focusFromFrame}
                        >
                            <label
                                htmlFor="text-draft-big"
                                className={css.label}
                            >
                                {t("composer.label")}
                            </label>
                            <textarea
                                id="text-draft-big"
                                className={css.bigTextarea}
                                value={draft}
                                autoFocus
                                onChange={event =>
                                    onDraftChange(event.target.value)
                                }
                                onKeyDown={handleKeyDown}
                                onPaste={handlePaste}
                                spellCheck={false}
                                wrap="off"
                                placeholder={t("composer.placeholder")}
                            />
                        </div>
                        <div className={css.bar}>
                            <span className={css.meta}>{meta}</span>
                            <IconButton
                                label={t("composer.collapse")}
                                tooltip={
                                    !isTouchDevice &&
                                    t("composer.collapseShortcut")
                                }
                                size="m"
                                onClick={closeBig}
                            >
                                <CollapseIcon aria-hidden />
                            </IconButton>
                            {sendButton}
                        </div>
                    </div>
                </div>
            )}
        </>
    );
}

/** A press on the padding around a textarea focuses it, with the caret at the end when it was not focused yet. */
function focusFromFrame(event: MouseEvent<HTMLElement>) {
    if (event.target !== event.currentTarget) {
        return;
    }
    const textarea = event.currentTarget.querySelector("textarea");
    if (!textarea) {
        return;
    }
    event.preventDefault();
    if (document.activeElement !== textarea) {
        textarea.focus();
        textarea.setSelectionRange(
            textarea.value.length,
            textarea.value.length
        );
    }
}
