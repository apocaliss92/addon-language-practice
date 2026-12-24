import { useState } from 'react'
import { View } from 'react-native'
import { SourcesScreen } from './SourcesScreen.js'

/**
 * A screen that credits a source and has no page of its own to leave for the sources: the Sources page is
 * shown over it and the screen stays mounted underneath, so a session keeps its place and a turned card
 * stays turned.
 */
export function SourcesOver({ children }: { readonly children: (onSources: () => void) => React.JSX.Element }): React.JSX.Element {
  const [open, setOpen] = useState(false)
  return (
    <View style={{ flex: 1 }}>
      <View style={{ flex: 1, display: open ? 'none' : 'flex' }}>{children(() => setOpen(true))}</View>
      {open ? <SourcesScreen onBack={() => setOpen(false)} /> : null}
    </View>
  )
}
