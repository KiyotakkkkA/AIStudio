import { Dropdown } from "@kiyotakkkka/zvs-uikit-lib";
import {
  mdiFileCogOutline,
  mdiArrowLeft,
  mdiArrowRight,
  mdiRotateRight,
  mdiContentCopy,
  mdiDeleteOutline,
} from "@mdi/js";
import { observer } from "mobx-react-lite";
import { useStore } from "../../../stores/useStore";
import IconDropdownButton from "../../../ui/atoms/buttons/IconDropdownButton";
import { ActionMenu, ActionMenuItem, ActionMenuSeparator } from "../../../ui/molecules/ActionMenu";

function PdfPageMenu() {
  const { workshop: w } = useStore();
  const { index, pages } = w.state;
  const label = "Действия со страницей";
  return (
    <Dropdown menuWidth={232} menuPlacement="bottom-left" disabled={w.busy}>
      <IconDropdownButton tooltip="top-left" path={mdiFileCogOutline} label={label} />
      <ActionMenu label={label}>
        <ActionMenuItem
          icon={mdiRotateRight}
          onClick={() => w.change({ rotation: ((w.page?.rotation ?? 0) + 90) % 360 })}
        >
          Изменить угол на +90°
        </ActionMenuItem>
        <ActionMenuSeparator />
        <ActionMenuItem icon={mdiContentCopy} onClick={w.duplicate}>
          Дублировать
        </ActionMenuItem>
        <ActionMenuItem icon={mdiArrowLeft} disabled={index === 0} onClick={() => w.move(-1)}>
          Переместить назад
        </ActionMenuItem>
        <ActionMenuItem
          icon={mdiArrowRight}
          disabled={index === pages.length - 1}
          onClick={() => w.move(1)}
        >
          Переместить вперёд
        </ActionMenuItem>
        <ActionMenuSeparator />
        <ActionMenuItem
          icon={mdiDeleteOutline}
          danger
          disabled={pages.length === 1}
          onClick={w.remove}
        >
          Удалить страницу
        </ActionMenuItem>
      </ActionMenu>
    </Dropdown>
  );
}
export default observer(PdfPageMenu);
