use orvian_core::{Catalog, ImportPlan, Result};
fn main() -> Result<()> {
    let source = std::env::args_os()
        .nth(1)
        .ok_or("Provide a v1 accounts.db path")?;
    let plan = ImportPlan::read(std::path::Path::new(&source))?;
    let mut scratch = Catalog::memory()?;
    let count = plan.apply(&mut scratch)?;
    assert_eq!(plan.apply(&mut scratch)?, 0);
    assert_eq!(count, scratch.account_count()?);
    println!(
        "{:?} — in-memory migration only, repeat imports added zero rows",
        plan.summary()
    );
    Ok(())
}
