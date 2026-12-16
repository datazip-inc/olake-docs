import React, {Children, isValidElement, type ReactElement, type ReactNode} from 'react';
import Tabs from '@theme/Tabs';

type Props = {
  /** TabItem value to leave out, so a product's docs only show the stacks that include it. */
  hide?: string;
  children: ReactNode;
};

/**
 * Docker Compose stack tabs (OLake Go + Fusion, OLake Go only, Fusion only), synced across pages
 * through groupId "olake-stack". `hide` drops one TabItem by its value.
 */
export default function StackTabs({hide, children}: Props) {
  const items = Children.toArray(children).filter(
    (child): child is ReactElement<{value: string}> =>
      isValidElement<{value: string}>(child) && child.props.value !== hide,
  );
  return (
    <Tabs queryString="stack" groupId="olake-stack">
      {items}
    </Tabs>
  );
}
